package pl.kingscastles.engine;

import pl.kingscastles.engine.model.Enums.TaxRate;
import pl.kingscastles.engine.model.UnitType;

/**
 * Every economic number in one place, so balancing after test games means editing one file.
 * Unit and building costs live on {@link pl.kingscastles.engine.model.UnitType} and
 * {@link pl.kingscastles.engine.model.BuildingType}. Values follow the game design document.
 */
public class Balance {
    /**
     * The rules a new game is played by. A game saved earlier is replayed from its orders, so it keeps the
     * rules it started with ({@link #forVersion}); change this number whenever a change here alters replays.
     */
    public static final int VERSION = 11;

    /**
     * The numbers a game of this rules version was played with. 0 = before longer games (November 2026),
     * 1 = before happiness points (December 2026), 2 = before the harder economy (December 2026),
     * 3 = before support in attacks (December 2026),
     * 4 = before the 2000 gold economic win and the palace news (December 2026),
     * 5 = before favourite terrain (December 2026),
     * 6 = before the Great King's final (no palace win, palace and conquests count at the end) (December 2026),
     * 7 = before the stronger vassal (loot from the treasury, peace between overlord and vassal) (December 2026),
     * 8 = before surrender (an army on an enemy's land may ask it to give up and become a vassal) (December 2026),
     * 9 = before the empire (a big land makes people happy and adds prestige) (December 2026),
     * 10 = before faster armies (twice the movement, castles protected until turn 15, bolder computer kings) (December 2026).
     */
    public static Balance forVersion(int version) {
        Balance b = new Balance();
        if (version < 11) {
            b.movePercent = 100;
            b.castleProtectedUntilTurn = 9;
            b.boldKings = false;
        }
        if (version < 10) {
            b.bigKingdomFields = 0;
            b.empireFields = 0;
        }
        if (version < 9) {
            b.surrender = false;
        }
        if (version < 8) {
            b.vassalLootPercent = 0;
            b.vassalPeace = false;
        }
        if (version < 7) {
            b.palaceWins = true;
            b.prestigePalace = 50;
            b.prestigeGoldPer = 10;
            b.prestigePerVassal = 0;
            b.prestigePerConquest = 0;
        }
        if (version < 6) {
            b.favouriteTerrainBonus = 0;
            b.knightRoughTerrainPenalty = 0;
        }
        if (version < 5) {
            b.economicWinGold = 900;
            b.palaceNews = false;
        }
        if (version < 4) {
            b.supportMax = 0;
        }
        if (version < 3) {
            b.taxLow = 2;
            b.taxMedium = 3;
            b.taxHigh = 4;
            b.castleIncome = 10;
            b.goldMineIncome = 5;
            b.marketIncome = 5;
            b.interestMax = 20;
        }
        if (version < 2) {
            b.happinessPoints = false;
            b.happyTaxHigh = -1;
            b.happyHunger = -1;
            b.happyFrom = 1;
        }
        if (version < 1) {
            b.ordersPerSettlement = 0;
            b.goldMineIncome = 10;
            b.palaceInstallments = 5;
            b.economicWinGold = 300;
        }
        return b;
    }

    // the turn
    /**
     * Orders a kingdom may give in one turn, all of one kind (army, buildings, economy or diplomacy).
     * Answers to treaty offers do not count. One move per turn keeps the game simple for children.
     */
    public int actionsPerTurn = 1;
    /**
     * In a Buildings or Army move every settlement (castle or village) may give this many orders, so a rich
     * kingdom with more settlements has more to spend its gold on. 0 keeps a move to {@link #actionsPerTurn} orders.
     */
    public int ordersPerSettlement = 1;

    // start
    public int startGold = 100;
    public int startFood = 10;
    public int startCastleFamilies = 3;
    public int startVillageFamilies = 3;
    public int newVillageFamilies = 2;

    // income
    /**
     * Gold every family pays per turn at a low, medium and high tax. Low tax is small on purpose: a king who
     * keeps it low has to earn with markets and mines; a higher tax pays more but costs happiness.
     */
    public int taxLow = 1;
    public int taxMedium = 2;
    public int taxHigh = 3;
    public int castleIncome = 5;
    public int forestGold = 1;
    public int goldMineIncome = 8;
    public int marketIncome = 6;
    public int tradeDealIncome = 5;
    public int interestPer100 = 5;
    public int interestMax = 10;
    public int sadTaxPenalty = 1;

    // happiness (see turn.Happiness)
    /**
     * Happiness points: every building for the people (market, inn, walls, finished Great Palace) adds
     * {@link #happyPerPublicBuilding}, too many soldiers take points away, and sad people send nobody to the army.
     * false = the older, simpler mood (tax, any inn, hunger).
     */
    public boolean happinessPoints = true;
    public int happyTaxLow = 1;
    public int happyTaxMedium = 0;
    public int happyTaxHigh = -2;
    public int happyPerPublicBuilding = 1;
    public int happyHunger = -2;
    /** Families per soldier the people accept calmly; every soldier above that takes one point away. */
    public int familiesPerSoldier = 2;
    /**
     * Living in an empire (see turn.Empire): a kingdom with this many fields of land is a big kingdom, with
     * {@link #empireFields} an empire. A castle and a village hold about 42 fields; each new settlement adds up to 25.
     * 0 = no such rule (older games).
     */
    public int bigKingdomFields = 60;
    public int empireFields = 80;
    public int happyBigKingdom = 1;
    public int happyEmpire = 2;
    /** Points from which people are happy; below 0 they are sad. */
    public int happyFrom = 3;

    // food
    public int meadowFood = 2;
    public int riverFood = 1;
    public int lakeFood = 1;
    public int farmFood = 3;
    public int growthSurplus = 5;

    // loans
    public int loanAmount = 100;
    public int loanTotal = 120;
    public int loanInstallment = 20;

    // market
    public int foodPriceStart = 3;
    public int foodPriceMin = 1;
    public int foodPriceMax = 5;
    /** Net volume (sold minus bought) that moves the price by 1. */
    public int priceStepVolume = 5;

    // war and peace
    public int peaceTurns = 5;
    /**
     * Castles cannot be taken until the end of this turn (a guard in one can still be beaten). Longer since armies walk
     * twice as far (rules version 11), so nobody is knocked out before the game gets going.
     */
    public int castleProtectedUntilTurn = 15;
    public int villageLoot = 20;
    public int vassalTribute = 10;
    /** Taking a castle takes this share of the new vassal's treasury at once. */
    public int vassalLootPercent = 50;
    /** An overlord and its vassal are at peace: they may not attack each other nor enter each other's settlements. */
    public boolean vassalPeace = true;
    public int freedomPrice = 150;
    /**
     * Surrender: a kingdom with a soldier on an enemy's land may ask it to give up (Diplomacy). A kingdom that agrees
     * becomes a vassal with no loot and no tribute: only the peace between overlord and vassal, the overlord's prestige
     * for a vassal and a step towards the military win. It may buy freedom like any vassal. false = older games.
     */
    public boolean surrender = true;
    public int pactTurns = 5;
    public int breakDelayTurns = 2;
    public int brokenPromiseMarkTurns = 5;
    public int maxAllianceSize = 3;
    /**
     * Support in an attack: every other fighting unit of the attacker standing next to the defender adds
     * {@link #supportPerUnit} to the attack, at most {@link #supportMax}. 0 = every battle is one against one.
     */
    public int supportPerUnit = 1;
    public int supportMax = 2;
    /**
     * Favourite terrain ({@link pl.kingscastles.engine.model.UnitType#favouriteTerrain}): an Archer in a forest and a
     * Spearman on the hills get this much more in attack (standing there) and in defense (attacked there).
     */
    public int favouriteTerrainBonus = 1;
    /** A Knight attacking a field of forest or hills loses this much: horses get stuck. */
    public int knightRoughTerrainPenalty = 1;

    /**
     * Movement of every unit in percent of its own {@link UnitType#move}: 100 = as designed, 200 = twice as far
     * (rules version 11: a march to a neighbour took so many turns that a game saw one or two conquests at most).
     */
    public int movePercent = 200;
    /**
     * Computer kings look for prey farther away (as far as their armies now walk), march every turn they have prey and
     * dare to attack with a smaller advantage. false = the older, more careful kings (games before rules version 11).
     */
    public boolean boldKings = true;

    /** Movement points of this unit type under {@link #movePercent} (rounded down, at least 1). */
    public int move(UnitType t) {
        return Math.max(1, t.move * movePercent / 100);
    }

    // settlements
    public int territoryRadius = 2;
    public int settlerMinDistance = 3;

    // ruins
    public int ruinsGoldMin = 30;
    public int ruinsGoldMax = 50;

    // help for the weakest
    public int helpEveryTurns = 5;
    public int helpGold = 20;

    // events
    public int eventChancePercent = 20;

    // great palace and victory
    public int palaceInstallment = 100;
    public int palaceInstallments = 15;
    /**
     * Gold a kingdom with a finished Great Palace needs to win before the last turn. 900 was reached around turn 30
     * of 60 by a computer king that quietly paid for the palace; 2000 leaves the others time to react.
     */
    public int economicWinGold = 2000;
    /**
     * true = a finished Great Palace with {@link #economicWinGold} ends the game at once (older games).
     * false = the game always goes to the last turn and the palace counts in the Great King's final
     * ({@link #prestigePalace}).
     */
    public boolean palaceWins = false;
    /**
     * Everyone hears when a kingdom starts the Great Palace, and every turn how much gold a kingdom with the
     * finished palace still lacks to win. false = only the finished palace is announced (older games).
     */
    public boolean palaceNews = true;
    public int militaryWinKingdoms = 4;

    // absent players
    public int idleTurnsBeforeAi = 3;

    // prestige
    public int prestigeGoldPer = 20;
    public int prestigePerFamily = 2;
    public int prestigePerBuilding = 5;
    public int prestigePerSettlement = 10;
    public int prestigeHappy = 15;
    public int prestigePerAlly = 10;
    public int prestigePalace = 100;
    /** For every kingdom that is the kingdom's vassal at the end. */
    public int prestigePerVassal = 30;
    /** For every village or castle the kingdom has taken in war (a lost one does not take it back). */
    public int prestigePerConquest = 15;
    public int prestigeBrokenPromise = -20;
    /** For a big kingdom or an empire at the end (see turn.Empire). */
    public int prestigeBigKingdom = 25;
    public int prestigeEmpire = 50;

    /** Gold one family pays per turn at this tax (before the sad people's discount). */
    public int taxPerFamily(TaxRate rate) {
        return switch (rate) {
            case LOW -> taxLow;
            case MEDIUM -> taxMedium;
            case HIGH -> taxHigh;
        };
    }
}
