// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title MiniGovernor — minimal on-chain governance, one per DAO.
/// @notice Proposals, votes and tally live on-chain. Voting power = the DAO token's balanceOf at vote time
///         (not snapshot-based — fine for a testnet demo, not flash-loan safe for mainnet).
interface IERC20Balance {
    function balanceOf(address a) external view returns (uint256);
}

contract MiniGovernor {
    IERC20Balance public immutable token;
    address public guardian; // can veto; set to the DAO owner/guardian
    uint256 public immutable quorum; // voting power (token wei) needed to pass
    uint256 public immutable votingPeriod; // seconds a proposal stays open

    struct Proposal {
        string title;
        string desc;
        address proposer;
        uint256 forVotes;
        uint256 againstVotes;
        uint256 start;
        uint256 end;
        bool executed;
        bool vetoed;
    }

    Proposal[] public proposals;
    mapping(uint256 => mapping(address => bool)) public hasVoted;

    event Proposed(uint256 indexed id, address indexed proposer, string title);
    event Voted(uint256 indexed id, address indexed voter, bool support, uint256 weight);
    event Executed(uint256 indexed id);
    event Vetoed(uint256 indexed id);

    constructor(address _token, address _guardian, uint256 _quorum, uint256 _votingPeriod) {
        token = IERC20Balance(_token);
        guardian = _guardian;
        quorum = _quorum;
        votingPeriod = _votingPeriod;
    }

    function propose(string calldata title, string calldata desc) external returns (uint256 id) {
        id = proposals.length;
        proposals.push(Proposal(title, desc, msg.sender, 0, 0, block.timestamp, block.timestamp + votingPeriod, false, false));
        emit Proposed(id, msg.sender, title);
    }

    function castVote(uint256 id, bool support) external {
        Proposal storage p = proposals[id];
        require(block.timestamp <= p.end && !p.vetoed && !p.executed, "voting closed");
        require(!hasVoted[id][msg.sender], "already voted");
        uint256 w = token.balanceOf(msg.sender);
        require(w > 0, "no voting power");
        hasVoted[id][msg.sender] = true;
        if (support) p.forVotes += w;
        else p.againstVotes += w;
        emit Voted(id, msg.sender, support, w);
    }

    function veto(uint256 id) external {
        require(msg.sender == guardian, "only guardian");
        proposals[id].vetoed = true;
        emit Vetoed(id);
    }

    function execute(uint256 id) external {
        Proposal storage p = proposals[id];
        require(!p.executed && !p.vetoed, "closed");
        require(p.forVotes >= quorum && p.forVotes > p.againstVotes, "not passed");
        p.executed = true;
        emit Executed(id);
    }

    function proposalCount() external view returns (uint256) {
        return proposals.length;
    }

    /// @return 0 active · 1 passed · 2 defeated · 3 executed · 4 vetoed
    function state(uint256 id) external view returns (uint8) {
        Proposal storage p = proposals[id];
        if (p.vetoed) return 4;
        if (p.executed) return 3;
        if (p.forVotes >= quorum && p.forVotes > p.againstVotes) return 1; // quorum met → passed
        if (block.timestamp <= p.end) return 0; // still open
        return 2; // time up, quorum never reached
    }
}
