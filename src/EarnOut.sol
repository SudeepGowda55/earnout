// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// The part of a v4.fun fee splitter Earn Out uses. One splitter exists per market; it pays the
/// creator's share of every trade to `creator()`, which is set at launch and can never change.
interface IFeeSplitter {
    function creator() external view returns (address);
    function creatorAccrued() external view returns (uint256);
    function creatorClaimed() external view returns (uint256);
    function claimCreator() external;
}

interface IERC20 {
    function totalSupply() external view returns (uint256);
    function balanceOf(address who) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title Earn Out
/// @notice A v4.fun market's creator fees, held until the team ships.
///
/// A v4.fun launch locks liquidity forever, so the one way a team can still take money and stop
/// building is the creator fee: up to 5% of every trade, paid to the address chosen at launch.
/// Launch with this contract as that address and the fees wait here. The team posts a ship
/// receipt (a release tag, its commit and a link); the fees collected so far are set aside for
/// it, and holders have a window to veto by locking tokens. With no veto, the fees go to the
/// team. If the team goes silent for too long, holders split what is left.
contract EarnOut {
    // ---------------------------------------------------------------- configuration (immutable)
    address public immutable team;
    uint64 public immutable window; // seconds holders have to veto a ship receipt
    uint64 public immutable silence; // seconds without a ship receipt before holders may wind down
    uint16 public immutable vetoBps; // share of total supply, locked in vetoes, that sinks a receipt
    uint64 public immutable claimPeriod; // seconds holders have to register after a wind-down

    // ---------------------------------------------------------------- set once by bind()
    IFeeSplitter public splitter;
    IERC20 public token;

    // ---------------------------------------------------------------- accounting
    uint256 public reserved; // ETH set aside for receipts that are still in their window
    uint256 public released; // ETH paid to the team so far
    uint64 public lastShip; // when the team last posted a receipt (or bound, at the start)

    struct Receipt {
        string tag;
        bytes32 commit;
        string url;
        uint128 amount; // ETH set aside for this receipt
        uint64 postedAt;
        uint128 vetoes; // tokens locked against it
        uint8 state; // 0 open, 1 released, 2 vetoed
    }

    Receipt[] public receipts;
    mapping(uint256 => mapping(address => uint256)) public vetoOf; // receipt => holder => tokens locked

    // Wind-down: if the team stops shipping, holders register tokens and split the escrow.
    uint64 public windDownAt; // 0 while the team is active
    uint256 public windDownPot; // ETH to split
    uint256 public registered; // tokens registered for the split
    mapping(address => uint256) public registeredOf;
    mapping(address => bool) public paidOut;

    uint256 private locked = 1;

    event Bound(address splitter, address token);
    event Pulled(uint256 amount);
    event Shipped(uint256 indexed id, string tag, bytes32 commit, string url, uint256 amount, uint64 closesAt);
    event Vetoed(uint256 indexed id, address indexed holder, uint256 tokens, uint256 total);
    event Released(uint256 indexed id, uint256 amount);
    event Sunk(uint256 indexed id, uint256 amount);
    event VetoWithdrawn(uint256 indexed id, address indexed holder, uint256 tokens);
    event WindDown(uint256 pot);
    event Registered(address indexed holder, uint256 tokens);
    event PaidOut(address indexed holder, uint256 eth, uint256 tokens);

    error NotTeam();
    error AlreadyBound();
    error NotBound();
    error WrongSplitter();
    error WindowOpen();
    error WindowClosed();
    error NotOpen();
    error NothingToShip();
    error StillActive();
    error WoundDown();
    error NotWoundDown();
    error ClaimPeriodOpen();
    error ClaimPeriodOver();
    error Nothing();
    error TransferFailed();
    error Reentrancy();

    modifier onlyTeam() {
        if (msg.sender != team) revert NotTeam();
        _;
    }

    modifier nonReentrant() {
        if (locked != 1) revert Reentrancy();
        locked = 2;
        _;
        locked = 1;
    }

    modifier active() {
        if (windDownAt != 0) revert WoundDown();
        _;
    }

    constructor(address team_, uint64 window_, uint64 silence_, uint16 vetoBps_, uint64 claimPeriod_) {
        require(team_ != address(0) && window_ > 0 && silence_ > window_ && vetoBps_ > 0 && vetoBps_ <= 10_000 && claimPeriod_ > 0, "bad config");
        team = team_;
        window = window_;
        silence = silence_;
        vetoBps = vetoBps_;
        claimPeriod = claimPeriod_;
    }

    receive() external payable {}

    /// The team binds the market after launching it with this contract as the fee receiver.
    /// Checking `creator()` proves the market really pays here.
    function bind(IFeeSplitter splitter_, IERC20 token_) external onlyTeam {
        if (address(splitter) != address(0)) revert AlreadyBound();
        if (splitter_.creator() != address(this)) revert WrongSplitter();
        splitter = splitter_;
        token = token_;
        lastShip = uint64(block.timestamp);
        emit Bound(address(splitter_), address(token_));
    }

    /// Anyone can move accrued creator fees from the splitter into escrow.
    function pull() public returns (uint256 amount) {
        if (address(splitter) == address(0)) revert NotBound();
        uint256 before = address(this).balance;
        if (splitter.creatorAccrued() > splitter.creatorClaimed()) splitter.claimCreator();
        amount = address(this).balance - before;
        if (amount > 0) emit Pulled(amount);
    }

    /// ETH held here that no receipt has claimed yet.
    function unassigned() public view returns (uint256) {
        if (windDownAt != 0) return 0;
        return address(this).balance - reserved;
    }

    /// The team posts a ship receipt. Everything collected so far is set aside for it.
    function ship(string calldata tag, bytes32 commit, string calldata url) external onlyTeam active nonReentrant returns (uint256 id) {
        if (address(splitter) == address(0)) revert NotBound();
        pull();
        uint256 amount = unassigned();
        if (amount == 0) revert NothingToShip();
        reserved += amount;
        lastShip = uint64(block.timestamp);
        id = receipts.length;
        receipts.push(Receipt(tag, commit, url, uint128(amount), uint64(block.timestamp), 0, 0));
        emit Shipped(id, tag, commit, url, amount, uint64(block.timestamp) + window);
    }

    /// A holder vetoes a receipt by locking tokens against it until its window closes.
    function veto(uint256 id, uint256 tokens) external active nonReentrant {
        Receipt storage r = receipts[id];
        if (r.state != 0) revert NotOpen();
        if (block.timestamp >= r.postedAt + window) revert WindowClosed();
        if (tokens == 0) revert Nothing();
        if (!token.transferFrom(msg.sender, address(this), tokens)) revert TransferFailed();
        vetoOf[id][msg.sender] += tokens;
        r.vetoes += uint128(tokens);
        emit Vetoed(id, msg.sender, tokens, r.vetoes);
    }

    function vetoThreshold() public view returns (uint256) {
        return (token.totalSupply() * vetoBps) / 10_000;
    }

    /// After the window: pay the team, or, if holders vetoed it, return the ETH to escrow.
    function settle(uint256 id) external nonReentrant {
        Receipt storage r = receipts[id];
        if (r.state != 0) revert NotOpen();
        if (block.timestamp < r.postedAt + window) revert WindowOpen();
        reserved -= r.amount;
        if (r.vetoes >= vetoThreshold()) {
            r.state = 2;
            emit Sunk(id, r.amount);
        } else {
            r.state = 1;
            released += r.amount;
            emit Released(id, r.amount);
            _send(team, r.amount);
        }
    }

    /// Holders take back the tokens they locked once the receipt is settled.
    function withdrawVeto(uint256 id) external nonReentrant {
        if (receipts[id].state == 0) revert NotOpen();
        uint256 tokens = vetoOf[id][msg.sender];
        if (tokens == 0) revert Nothing();
        vetoOf[id][msg.sender] = 0;
        if (!token.transfer(msg.sender, tokens)) revert TransferFailed();
        emit VetoWithdrawn(id, msg.sender, tokens);
    }

    /// If the team has posted nothing for `silence`, anyone can start the wind-down. Open
    /// receipts must be settled first, so a team in the middle of a window is never cut off.
    function windDown() external nonReentrant {
        if (address(splitter) == address(0)) revert NotBound();
        if (windDownAt != 0) revert WoundDown();
        if (block.timestamp < lastShip + silence) revert StillActive();
        if (reserved != 0) revert WindowOpen();
        pull();
        windDownAt = uint64(block.timestamp);
        windDownPot = address(this).balance;
        emit WindDown(windDownPot);
    }

    /// During the claim period, holders register tokens (locked here) for their share.
    function register(uint256 tokens) external nonReentrant {
        if (windDownAt == 0) revert NotWoundDown();
        if (block.timestamp >= windDownAt + claimPeriod) revert ClaimPeriodOver();
        if (tokens == 0) revert Nothing();
        if (!token.transferFrom(msg.sender, address(this), tokens)) revert TransferFailed();
        registeredOf[msg.sender] += tokens;
        registered += tokens;
        emit Registered(msg.sender, tokens);
    }

    /// After the claim period: each registered holder takes their share and their tokens back.
    function claim() external nonReentrant {
        if (windDownAt == 0) revert NotWoundDown();
        if (block.timestamp < windDownAt + claimPeriod) revert ClaimPeriodOpen();
        uint256 tokens = registeredOf[msg.sender];
        if (tokens == 0 || paidOut[msg.sender]) revert Nothing();
        paidOut[msg.sender] = true;
        uint256 eth = (windDownPot * tokens) / registered;
        if (!token.transfer(msg.sender, tokens)) revert TransferFailed();
        emit PaidOut(msg.sender, eth, tokens);
        _send(msg.sender, eth);
    }

    function receiptCount() external view returns (uint256) {
        return receipts.length;
    }

    function _send(address to, uint256 amount) private {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
