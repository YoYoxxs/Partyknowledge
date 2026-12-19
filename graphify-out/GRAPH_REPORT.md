# Graph Report - Partyknowledge  (2026-12-18)

## Corpus Check
- Corpus is ~42,856 words - fits in a single context window. You may not need a graph.

## Summary
- 441 nodes · 728 edges · 19 communities (14 shown, 5 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 39 edges (avg confidence: 0.84)
- Token cost: 262,850 input · 0 output

## Community Hubs (Navigation)
- Office Board Panels
- Phone Relay C++ Subsystem
- Office 3D Rooms
- Office 3D Scene and People
- Marketing and Release Docs
- Relay Tests and Bell
- Employee Agent Roles
- Relay Package Setup
- Door Vote Fairness
- Relay Room Server
- Company Guide and Board Protocol
- Unreal Build Targets
- Phone Page Messages
- Office Page Build
- graphify Rules
- Unreal MCP Config
- Project README

## God Nodes (most connected - your core abstractions)
1. `UPhoneRelaySubsystem` - 33 edges
2. `staffCard()` - 16 edges
3. `run()` - 15 edges
4. `Room` - 13 edges
5. `Done checklists per department` - 13 edges
6. `panel()` - 12 edges
7. `makeMan()` - 11 edges
8. `esc()` - 11 edges
9. `Client` - 10 edges
10. `PartyKnowledge Company Guide` - 10 edges

## Surprising Connections (you probably didn't know these)
- `Departments and milestones M1-M11` --references--> `Done checklists per department`  [EXTRACTED]
  CLAUDE.md → Docs/Company/checklists.md
- `Hidden Votes Until Reveal` --conceptually_related_to--> `showVote()`  [INFERRED]
  Docs/Design/door-vote.md → Relay/public/index.html
- `PartyKnowledge Privacy Policy Draft` --references--> `Seat Token (reconnect)`  [INFERRED]
  Docs/Release/privacy-policy.md → Relay/public/index.html
- `graphify skill trigger (/graphify)` --conceptually_related_to--> `graphify usage rules`  [INFERRED]
  .claude/CLAUDE.md → CLAUDE.md
- `game-designer agent (Karim)` --references--> `11-step match structure (questions, cards, mini games, showdown)`  [EXTRACTED]
  .claude/agents/game-designer.md → CLAUDE.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Eight company departments (subagents)** — _claude_agents_content_editor_content_editor, _claude_agents_game_designer_game_designer, _claude_agents_gameplay_engineer_gameplay_engineer, _claude_agents_marketing_marketing, _claude_agents_phone_network_engineer_phone_network_engineer, _claude_agents_qa_tester_qa_tester, _claude_agents_steam_release_steam_release, _claude_agents_ui_art_lead_ui_art_lead [EXTRACTED 1.00]
- **Owner approval gate** — claude_owner_approves_rule, claude_owner_approval_required_list, claude_owner_replies_from_board, _claude_agents_marketing_no_publish_red_line, _claude_agents_steam_release_release_red_line [INFERRED 0.85]
- **Live office board system** — claude_live_office_board, claude_board_protocol, claude_board_data_schema, claude_bell_mjs, claude_daily_brief, docs_company_board_status_board [INFERRED 0.85]
- **Release Readiness Documents** — docs_release_licenses, docs_release_packaging_check, docs_release_privacy_policy [INFERRED 0.85]
- **Phone Page Game Screens Dispatched by onGame** — relay_public_index_ongame, relay_public_index_showanswers, relay_public_index_showvote, relay_public_index_showdraft, relay_public_index_showmini [EXTRACTED 1.00]
- **Question Bank Build Pipeline** — questionbank_readme_questions_csv, questionbank_build_questionbank, questionbank_readme_dt_questionbank, questionbank_readme_validation_checks [EXTRACTED 1.00]

## Communities (19 total, 5 thin omitted)

### Community 0 - "Office Board Panels"
Cohesion: 0.08
Nodes (59): apply(), ask(), BOSS, clock(), D, daysDown(), decide(), DOOR (+51 more)

### Community 1 - "Phone Relay C++ Subsystem"
Cohesion: 0.06
Nodes (15): UPhoneRelaySubsystem::CloseRoom(), UPhoneRelaySubsystem::Deinitialize(), UPhoneRelaySubsystem::GetJoinUrl(), UPhoneRelaySubsystem::IsRoomOpen(), IWebSocket, UPhoneRelaySubsystem, FPhoneInfo, Color (+7 more)

### Community 2 - "Office 3D Rooms"
Cohesion: 0.07
Nodes (38): BC, BOARD, bossBoards(), box(), brick, brickM, C(), ceiling() (+30 more)

### Community 3 - "Office 3D Scene and People"
Cohesion: 0.08
Nodes (38): aim(), at, bake(), bake2(), baseView(), building, chairs, CL (+30 more)

### Community 4 - "Marketing and Release Docs"
Cohesion: 0.06
Nodes (27): 30-Second Trailer Script Draft, Two-Week TikTok/Instagram Plan Draft, Six Mini Games (Vault Heist, Blind Alibi, Mystery Boxes, Wheel of Chaos, Majority Rules, Hot Potato), Six Short Videos (join, selfie, door, card, mini games, reveal), Asset License Register, FileMediaSource Videos Pointing to Downloads, Kenney Board Game Icons (CC0), Relay Libraries (qrcode-generator, jsqr, wrangler) (+19 more)

### Community 5 - "Relay Tests and Bell"
Cohesion: 0.11
Nodes (19): s, check(), checkStorage(), Client, comeBack(), errors, gameNeverReturns(), gameReturns() (+11 more)

### Community 6 - "Employee Agent Roles"
Cohesion: 0.11
Nodes (17): content-editor agent (Nader), Question bank workflow (Questions.csv + Build-QuestionBank.ps1 -CheckOnly), Balance simulation for 2/4/8 players, game-designer agent (Karim), gameplay-engineer agent (Fahd), marketing agent (Rami), Phone-server-game message format, phone-network-engineer agent (Tariq) (+9 more)

### Community 7 - "Relay Package Setup"
Cohesion: 0.10
Nodes (25): jsqr, qrcode-generator, wrangler, dependencies, qrcode-generator@^1.4.4, description, devDependencies, jsqr@^1.4.0 (+17 more)

### Community 8 - "Door Vote Fairness"
Cohesion: 0.13
Nodes (17): Door Vote Fairness (Task 38), bLostLastMainVote, DoorDoubleVoteChance, DoorDoubleVoteWeight, BASE, leaders(), luckyDouble(), majority() (+9 more)

### Community 9 - "Relay Room Server"
Cohesion: 0.23
Nodes (8): cleanColor(), cleanName(), cleanToken(), fetch(), isWebSocket(), makeCode(), randomHex(), Room

### Community 10 - "Company Guide and Board Protocol"
Cohesion: 0.15
Nodes (12): Board data schema (employees, events, tasks, levels, days, lessons, meetings, needs, orders), Board status protocol, CEO (main session) role, Daily brief (partyknowledge-daily-brief), Departments and milestones M1-M11, Employee levels and XP system, Live office board (artifact database), Meeting room (+4 more)

### Community 11 - "Unreal Build Targets"
Cohesion: 0.18
Nodes (3): Partyknowledge, PartyknowledgeTarget, PartyknowledgeEditorTarget

### Community 12 - "Phone Page Messages"
Cohesion: 0.23
Nodes (10): game() msg sender, Relay Message Protocol (op hello/msg/photo/ping; t seat/lobby/answer/vote/draft/hand/heckle), onGame(), onMessage(), parseCards(), renderHand(), renderJoining() still-joining guard, showDraft() (+2 more)

### Community 13 - "Office Page Build"
Cohesion: 0.17
Nodes (9): boss, GLB, h, licence, post, R(), S, setup (+1 more)

## Knowledge Gaps
- **36 isolated node(s):** `Name`, `Color`, `Socket`, `KeepAliveHandle`, `Listener` (+31 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 183 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `R()` connect `Office Page Build` to `Office Board Panels`?**
  _High betweenness centrality (0.106) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `staffCard()` (e.g. with `needCard()` and `orderLi()`) actually correct?**
  _`staffCard()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Name`, `Color`, `Socket` to the rest of the system?**
  _36 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Office Board Panels` be split into smaller, more focused modules?**
  _Cohesion score 0.07936507936507936 - nodes in this community are weakly interconnected._
- **Why does `view()` connect `Office 3D Scene and People` to `Office Board Panels`?**
  _High betweenness centrality (0.067) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `run()` (e.g. with `.send()` and `.until()`) actually correct?**
  _`run()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Should `Phone Relay C++ Subsystem` be split into smaller, more focused modules?**
  _Cohesion score 0.05513784461152882 - nodes in this community are weakly interconnected._