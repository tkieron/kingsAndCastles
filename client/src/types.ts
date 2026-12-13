// What the server sends. Mirrors server/src/main/java/pl/kingscastles/server/web/Views.java.

export type Controller = 'HUMAN' | 'AI_BEGINNER' | 'AI_ADVANCED' | 'AI_PRO';
export type TaxRate = 'LOW' | 'MEDIUM' | 'HIGH';
export type Mood = 'HAPPY' | 'NORMAL' | 'SAD';
/** SURRENDER is only ever an offer: saying yes makes the one who answered a vassal (rules version 9). */
export type TreatyType = 'PACT' | 'TRADE' | 'ALLIANCE' | 'SURRENDER';
export type BuildingType =
  | 'FARM' | 'MARKET' | 'GOLD_MINE' | 'INN' | 'TREASURY' | 'BARRACKS' | 'WALLS' | 'BRIDGE' | 'GREAT_PALACE';
export type Place = 'VILLAGE' | 'CASTLE' | 'SETTLEMENT' | 'HILLS_TILE' | 'RIVER_TILE';
export type UnitType = 'SPEARMAN' | 'ARCHER' | 'KNIGHT' | 'RAM' | 'SETTLER';
export type Status = 'LOBBY' | 'PLAYING' | 'FINISHED';

export interface Pos { x: number; y: number }

export interface RoomSettings {
  turnSeconds: number;
  maxTurns: number;
  seats: Controller[];
  emptySeatLevel: Controller;
  /** The turn ends when most children are done (half of an even number cut it short); the turn length stays. */
  endWhenMostDone?: boolean;
}

export interface Seat {
  seat: number;
  kingdom: string;
  name: string;
  color: string;
  controller: Controller;
  player?: string;
  /** the kingdom's name chosen by the child; missing = the kingdom's own name */
  realm?: string;
  /** the child's picture, 0-9 kings, 10-19 queens */
  avatar?: number;
}

export interface Lobby { code: string; status: Status; settings: RoomSettings; seats: Seat[] }

export interface KingdomView {
  id: string;
  name: string;
  color: string;
  playerName?: string;
  /** the kingdom's name chosen by the child; missing = the kingdom's own name */
  realm?: string;
  /** the child's picture, 0-9 kings, 10-19 queens (only for children's kingdoms) */
  avatar?: number;
  controller: Controller;
  autopilot: boolean;
  overlord?: string;
  /** A vassal that gave up without a fight: it pays no tribute. */
  surrendered?: boolean;
  /** Fields of land now (missing when the game does not count land), and 1 for a big kingdom, 2 for an empire after the last turn (rules version 10). */
  fields?: number;
  empireLevel?: number;
  mood: Mood;
  prestige: number;
  palaceDone: boolean;
  palacePaid: number;
  promiseBreaker: boolean;
  gold?: number;
  food?: number;
  loanLeft?: number;
  tax?: TaxRate;
  /** Happiness points after the last turn (own kingdom only); below 0 the people are sad. */
  happiness?: number;
  /** Where the points come from, e.g. {key:'happy.building', points:2, params:{building:'MARKET', n:2}}. */
  happinessLines?: HappinessLine[];
  /** Sad people send nobody to the army: only a settler may be trained. */
  noNewSoldiers?: boolean;
}

export interface HappinessLine { key: string; points: number; params: Record<string, unknown> }

export interface SettlementView {
  id: number;
  name: string;
  pos: Pos;
  castle: boolean;
  owner: string;
  families: number;
  capacity: number;
  buildings: BuildingType[];
}

export interface UnitView { id: number; owner: string; type: UnitType; pos: Pos }
export interface TreatyView { type: TreatyType; a: string; b: string; signedTurn: number; endsAfterTurn: number }
export interface ProposalView { from: string; to: string; type: TreatyType }

export interface ChronicleEvent { phase: number; key: string; visibleTo: string[]; params: Record<string, unknown> }
export interface LedgerLine { key: string; gold: number; params: Record<string, unknown> }
export interface ReportView {
  turn: number;
  events: ChronicleEvent[];
  ledger: LedgerLine[];
  prestige: Record<string, number>;
}

export interface MapView {
  width: number;
  height: number;
  /** M meadow, F forest, H hills, A mountain, R river, L lake */
  rows: string[];
  improvements: { pos: Pos; building: BuildingType }[];
  ruins: Pos[];
}

export interface GameState {
  code: string;
  status: Status;
  turn: number;
  maxTurns: number;
  turnEndsAt?: number;
  turnSeconds: number;
  foodPrice: number;
  me?: string;
  map: MapView;
  kingdoms: KingdomView[];
  settlements: SettlementView[];
  units: UnitView[];
  treaties: TreatyView[];
  proposals: ProposalView[];
  myOrders: Order[];
  ready: string[];
  finished: boolean;
  winners: string[];
  winReason?: string;
  report?: ReportView;
  /** Frozen: the clock stands still until someone presses "Carry on". */
  paused?: boolean;
  /** This game's rules let a kingdom demand surrender (false in games started before rules version 9). */
  surrender?: boolean;
  /** This game's movement in percent of every unit's own move (200 from rules version 11; missing = 100). */
  movePercent?: number;
  /** Castles cannot be taken until the end of this turn in this game (15 from rules version 11, 9 before). */
  castleProtectedUntilTurn?: number;
  /** Who froze it: a kingdom id, "host", or "auto" when everyone had left. */
  pausedBy?: string;
  /** "End the turn when most are done" is on for this game. */
  endWhenMostDone?: boolean;
  /** ... and half of the children already cut this turn short. */
  shortened?: boolean;
  /** The turn's clock has not started yet: it waits until most children have closed the turn summary. */
  waitingForSummary?: boolean;
  /** Kingdoms whose child closed this turn's summary. */
  summaryRead?: string[];
}

export interface Problem { orderIndex: number; key: string }

/** One order. "order" names the kind (the server's JSON tag); treaty orders have their own "type". */
export type Order =
  | { order: 'setTax'; rate: TaxRate }
  | { order: 'build'; settlementId: number; building: BuildingType }
  | { order: 'buildOnTile'; pos: Pos; building: BuildingType }
  | { order: 'recruit'; settlementId: number; unit: UnitType }
  | { order: 'move'; unitId: number; path: Pos[] }
  | { order: 'attack'; unitId: number; target: Pos }
  | { order: 'foundVillage'; unitId: number; name: string }
  | { order: 'gift'; to: string; gold: number; food: number }
  | { order: 'market'; buyFood: number; sellFood: number }
  | { order: 'takeLoan' }
  | { order: 'buyFreedom' }
  | { order: 'proposeTreaty'; to: string; type: TreatyType }
  | { order: 'acceptTreaty'; from: string; type: TreatyType }
  | { order: 'rejectTreaty'; from: string; type: TreatyType }
  | { order: 'breakTreaty'; with: string; type: TreatyType };

export interface Rules {
  buildings: { type: BuildingType; cost: number; place: Place }[];
  units: { type: UnitType; cost: number; upkeep: number; attack: number; defense: number; move: number; needsBarracks: boolean }[];
  kingdoms: { id: string; name: string; color: string; castle: string; village: string }[];
  balance: Record<string, number>;
}
