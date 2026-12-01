package pl.kingscastles.engine;

import org.junit.jupiter.api.Test;
import pl.kingscastles.engine.model.BuildingType;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.model.Settlement;
import pl.kingscastles.engine.model.Terrain;
import pl.kingscastles.engine.model.Unit;
import pl.kingscastles.engine.model.UnitType;
import pl.kingscastles.engine.order.Order;
import pl.kingscastles.engine.turn.Combat;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.*;
import static pl.kingscastles.engine.TestWorld.p;

class WarTest {

    /** Dice that roll the given numbers in order. */
    static final class FixedDice extends Random {
        private final Deque<Integer> rolls = new ArrayDeque<>();

        FixedDice(int... values) {
            for (int v : values) {
                rolls.add(v);
            }
        }

        @Override
        public int nextInt(int bound) {
            return rolls.poll() - 1;
        }
    }

    @Test
    void battleMathIsTheOneShownToChildren() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 0);
        w.kingdom("owl", 0);
        w.terrain(3, 2, Terrain.FOREST);
        Unit knight = w.unit("fox", UnitType.KNIGHT, 2, 2);
        Unit archer = w.unit("owl", UnitType.ARCHER, 3, 2);

        Combat.Result r = Combat.attack(w.s, knight, archer, new FixedDice(3, 5));
        // knight 5 + strong 2 − forest 1 + dice 3 = 9, archer 2 + forest 1 + archer in a forest 1 + dice 5 = 9: a tie
        assertEquals(9, r.attacker().total());
        assertEquals(9, r.defender().total());
        assertEquals(-1, r.attacker().terrain());
        assertEquals(2, r.defender().terrain());
        assertFalse(r.attackerWins());
    }

    @Test
    void aTieGoesToTheDefender() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 0);
        w.kingdom("owl", 0);
        Unit a = w.unit("fox", UnitType.SPEARMAN, 2, 2);
        Unit d = w.unit("owl", UnitType.SPEARMAN, 3, 2);
        // 2 + 4 = 6 vs 3 + 3 = 6
        assertFalse(Combat.attack(w.s, a, d, new FixedDice(4, 3)).attackerWins());
    }

    @Test
    void wallsHelpDefendersAndRamsBreakWalls() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 0);
        w.kingdom("owl", 0);
        Settlement v = w.village("owl", 3, 2);
        v.buildings.add(BuildingType.WALLS);
        Unit spear = w.unit("owl", UnitType.SPEARMAN, 3, 2);
        Unit knight = w.unit("fox", UnitType.KNIGHT, 2, 2);
        Unit ram = w.unit("fox", UnitType.RAM, 2, 3);

        Combat.Result k = Combat.attack(w.s, knight, spear, new FixedDice(6, 1));
        assertEquals(3 + 3 + 1, k.defender().total());
        // knight 5 + ram next to the spearman supports 1 + dice 6
        assertEquals(5 + 1 + 6, k.attacker().total());

        Combat.Result r = Combat.attack(w.s, ram, spear, new FixedDice(1, 1));
        // ram 1 + walls 6 + knight supports 1 + dice 1
        assertEquals(1 + 6 + 1 + 1, r.attacker().total());
    }

    @Test
    void takingAnEmptyVillageMovesInAndTakesLoot() {
        TestWorld w = TestWorld.meadow().war();
        Kingdom fox = w.kingdom("fox", 0);
        Kingdom owl = w.kingdom("owl", 50);
        Settlement v = w.village("owl", 3, 2);
        v.families = 0;
        Unit knight = w.unit("fox", UnitType.KNIGHT, 2, 2);
        w.order("fox", new Order.Attack(knight.id, p(3, 2)));
        w.endTurn();
        assertEquals(p(3, 2), knight.pos);
        assertEquals("fox", v.owner);
        assertEquals(1, fox.conquests, "a taken village counts for prestige");
        assertEquals(30, owl.gold);
        assertEquals(20 - 5, fox.gold, "20 loot minus the knight's 5 upkeep");
    }

    @Test
    void attackingNeedsTheTargetNextToTheUnit() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 100);
        w.kingdom("owl", 100);
        Unit knight = w.unit("fox", UnitType.KNIGHT, 2, 2);
        Unit far = w.unit("owl", UnitType.SPEARMAN, 5, 2);
        var report = w.endTurn();
        w.order("fox", new Order.Attack(knight.id, p(5, 2)));
        report = w.endTurn();
        assertTrue(w.alive(far));
        assertTrue(report.events().stream().anyMatch(e -> e.key().equals("chronicle.attackOutOfReach")));
    }

    @Test
    void castlesAreSafeAtTheStart() {
        TestWorld w = TestWorld.meadow();
        w.s.balance.peaceTurns = 0;
        w.kingdom("fox", 100);
        Kingdom owl = w.kingdom("owl", 100);
        Settlement castle = w.castle("owl", 3, 2);
        Unit knight = w.unit("fox", UnitType.KNIGHT, 2, 2);
        w.order("fox", new Order.Attack(knight.id, castle.pos));
        w.endTurn();
        assertNull(owl.overlord);
        assertEquals(p(2, 2), knight.pos);
    }

    @Test
    void takingACastleMakesAVassalWhoPlaysOnAndCanBuyFreedom() {
        TestWorld w = TestWorld.meadow().war();
        Kingdom fox = w.kingdom("fox", 0);
        Kingdom owl = w.kingdom("owl", 400);
        Settlement castle = w.castle("owl", 6, 6);
        castle.families = 0;
        Unit knight = w.unit("fox", UnitType.KNIGHT, 5, 6);
        w.order("fox", new Order.Attack(knight.id, castle.pos));
        w.endTurn();
        assertEquals("fox", owl.overlord);
        assertEquals(1, fox.conquests, "a taken castle counts for prestige");
        assertEquals("owl", castle.owner, "the castle stays the vassal's home");
        assertNotEquals(castle.pos, knight.pos, "the winner's unit steps out of the castle");

        int foxBefore = fox.gold;
        w.order("owl", new Order.BuyFreedom());
        w.endTurn();
        assertNull(owl.overlord);
        assertTrue(fox.gold >= foxBefore + 150 - 5);
    }

    @Test
    void fasterUnitsAttackFirstAndABeatenUnitDoesNotStrikeBack() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 1000);
        w.kingdom("owl", 1000);
        Unit settler = w.unit("owl", UnitType.SETTLER, 3, 2);
        Unit knight = w.unit("fox", UnitType.KNIGHT, 2, 2);
        Unit ram = w.unit("owl", UnitType.RAM, 2, 3);
        // the owl ram attacks the knight, the knight attacks the settler: the knight goes first
        w.order("owl", new Order.Attack(ram.id, knight.pos));
        w.order("fox", new Order.Attack(knight.id, settler.pos));
        var report = w.endTurn();
        var battles = report.events().stream().filter(e -> e.key().equals("chronicle.battle")).toList();
        assertFalse(battles.isEmpty());
        assertEquals(UnitType.KNIGHT, battles.get(0).params().get("attackerUnit"));
    }

    @Test
    void ownUnitsNextToTheDefenderSupportTheAttack() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 0);
        w.kingdom("owl", 0);
        Unit target = w.unit("owl", UnitType.SPEARMAN, 5, 5);
        Unit attacker = w.unit("fox", UnitType.SPEARMAN, 4, 5);

        // alone: 2 + dice 4 = 6
        Combat.Result alone = Combat.attack(w.s, attacker, target, new FixedDice(4, 1));
        assertEquals(0, alone.attacker().support());
        assertEquals(6, alone.attacker().total());

        // one friend next to the defender (diagonal counts): +1
        w.unit("fox", UnitType.ARCHER, 6, 6);
        Combat.Result one = Combat.attack(w.s, attacker, target, new FixedDice(4, 1));
        assertEquals(1, one.attacker().support());
        assertEquals(1, one.attacker().bonus());
        assertEquals(7, one.attacker().total());

        // three friends: still at most +2
        w.unit("fox", UnitType.KNIGHT, 5, 4);
        w.unit("fox", UnitType.RAM, 5, 6);
        Combat.Result many = Combat.attack(w.s, attacker, target, new FixedDice(4, 1));
        assertEquals(2, many.attacker().support());
        assertEquals(8, many.attacker().total());
        // the defender gets no support
        assertEquals(0, many.defender().support());
    }

    @Test
    void settlersStrangersAndFarUnitsDoNotSupport() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 0);
        w.kingdom("owl", 0);
        w.kingdom("cat", 0);
        Unit target = w.unit("owl", UnitType.SPEARMAN, 5, 5);
        Unit attacker = w.unit("fox", UnitType.SPEARMAN, 4, 5);
        w.unit("fox", UnitType.SETTLER, 6, 5);      // settlers do not fight
        w.unit("cat", UnitType.KNIGHT, 5, 4);       // another kingdom
        w.unit("owl", UnitType.KNIGHT, 5, 6);       // the defender's own friend
        w.unit("fox", UnitType.KNIGHT, 7, 5);       // two fields away
        w.unit("fox", UnitType.ARCHER, 3, 5);       // next to the attacker, not to the defender
        assertEquals(0, Combat.attack(w.s, attacker, target, new FixedDice(4, 1)).attacker().support());
    }

    @Test
    void gamesStartedBeforeSupportKeepOneOnOneBattles() {
        TestWorld w = TestWorld.meadow().war();
        w.s.balance.supportMax = Balance.forVersion(3).supportMax;
        w.kingdom("fox", 0);
        w.kingdom("owl", 0);
        Unit target = w.unit("owl", UnitType.SPEARMAN, 5, 5);
        Unit attacker = w.unit("fox", UnitType.SPEARMAN, 4, 5);
        w.unit("fox", UnitType.KNIGHT, 6, 5);
        assertEquals(0, Combat.attack(w.s, attacker, target, new FixedDice(4, 1)).attacker().support());
        assertEquals(2, Balance.forVersion(Balance.VERSION).supportMax);
    }

    @Test
    void theChronicleShowsTheSupport() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 1000);
        w.kingdom("owl", 1000);
        Unit target = w.unit("owl", UnitType.SPEARMAN, 5, 5);
        Unit attacker = w.unit("fox", UnitType.KNIGHT, 4, 5);
        w.unit("fox", UnitType.SPEARMAN, 6, 5);
        w.order("fox", new Order.Attack(attacker.id, target.pos));
        var report = w.endTurn();
        var battle = report.events().stream().filter(e -> e.key().equals("chronicle.battle")).findFirst().orElseThrow();
        assertEquals(1, battle.params().get("attackerSupport"));
    }

    @Test
    void archersLoveForestsAndSpearmenLoveHills() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 0);
        w.kingdom("owl", 0);
        w.terrain(2, 2, Terrain.FOREST);
        w.terrain(3, 2, Terrain.HILLS);
        Unit archer = w.unit("fox", UnitType.ARCHER, 2, 2);
        Unit spear = w.unit("owl", UnitType.SPEARMAN, 3, 2);

        // archer in a forest attacks: 3 + strong 2 + forest 1 + dice 1 = 7
        // spearman on the hills defends: 3 + hills 1 + spearman on hills 1 + dice 1 = 6
        Combat.Result r = Combat.attack(w.s, archer, spear, new FixedDice(1, 1));
        assertEquals(1, r.attacker().terrain());
        assertEquals(7, r.attacker().total());
        assertEquals(2, r.defender().terrain());
        assertEquals(6, r.defender().total());

        // the other way round: the spearman on the hills attacks +1, the archer in the forest defends +2
        Combat.Result back = Combat.attack(w.s, spear, archer, new FixedDice(1, 1));
        assertEquals(1, back.attacker().terrain());
        assertEquals(2 + 1 + 1, back.attacker().total());
        assertEquals(2, back.defender().terrain());
        assertEquals(2 + 2 + 1, back.defender().total());
    }

    @Test
    void favouriteTerrainCountsOnlyForTheRightUnitAndKnightsDislikeRoughFields() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 0);
        w.kingdom("owl", 0);
        w.terrain(2, 2, Terrain.HILLS);
        w.terrain(3, 2, Terrain.FOREST);
        w.terrain(3, 3, Terrain.HILLS);
        Unit archerOnHills = w.unit("fox", UnitType.ARCHER, 2, 2);
        Unit spearInForest = w.unit("owl", UnitType.SPEARMAN, 3, 2);
        Unit knight = w.unit("fox", UnitType.KNIGHT, 4, 3);
        Unit ram = w.unit("owl", UnitType.RAM, 3, 3);
        Unit meadowSpear = w.unit("owl", UnitType.SPEARMAN, 5, 3);

        // an archer on the hills and a spearman in a forest: only the usual +1 for the defender's field
        Combat.Result r = Combat.attack(w.s, archerOnHills, spearInForest, new FixedDice(1, 1));
        assertEquals(0, r.attacker().terrain());
        assertEquals(1, r.defender().terrain());

        // a knight attacking the hills: −1; attacking a meadow: nothing
        assertEquals(-1, Combat.attack(w.s, knight, ram, new FixedDice(1, 1)).attacker().terrain());
        assertEquals(0, Combat.attack(w.s, knight, meadowSpear, new FixedDice(1, 1)).attacker().terrain());
    }

    @Test
    void gamesStartedBeforeFavouriteTerrainKeepTheOldNumbers() {
        TestWorld w = TestWorld.meadow().war();
        Balance old = Balance.forVersion(5);
        w.s.balance.favouriteTerrainBonus = old.favouriteTerrainBonus;
        w.s.balance.knightRoughTerrainPenalty = old.knightRoughTerrainPenalty;
        w.kingdom("fox", 0);
        w.kingdom("owl", 0);
        w.terrain(3, 2, Terrain.FOREST);
        Unit knight = w.unit("fox", UnitType.KNIGHT, 2, 2);
        Unit archer = w.unit("owl", UnitType.ARCHER, 3, 2);
        Combat.Result r = Combat.attack(w.s, knight, archer, new FixedDice(3, 5));
        assertEquals(10, r.attacker().total());
        assertEquals(8, r.defender().total());
        assertEquals(1, Balance.forVersion(Balance.VERSION).favouriteTerrainBonus);
    }

    @Test
    void theChronicleShowsTheTerrain() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 1000);
        w.kingdom("owl", 1000);
        w.terrain(5, 5, Terrain.HILLS);
        Unit target = w.unit("owl", UnitType.SPEARMAN, 5, 5);
        Unit attacker = w.unit("fox", UnitType.KNIGHT, 4, 5);
        w.order("fox", new Order.Attack(attacker.id, target.pos));
        var battle = w.endTurn().events().stream().filter(e -> e.key().equals("chronicle.battle")).findFirst().orElseThrow();
        assertEquals(-1, battle.params().get("attackerTerrain"));
        assertEquals(2, battle.params().get("defenderTerrain"));
    }

    @Test
    void takingACastleTakesHalfTheTreasuryAndSaysSo() {
        TestWorld w = TestWorld.meadow().war();
        Kingdom fox = w.kingdom("fox", 0);
        Kingdom owl = w.kingdom("owl", 301);
        Settlement castle = w.castle("owl", 6, 6);
        castle.families = 0;
        Unit knight = w.unit("fox", UnitType.KNIGHT, 5, 6);
        w.order("fox", new Order.Attack(knight.id, castle.pos));
        var report = w.endTurn();
        var news = report.events().stream().filter(e -> e.key().equals("chronicle.castleCaptured")).findFirst().orElseThrow();
        assertEquals(150, news.params().get("loot"), "half of 301 gold, rounded down");
        assertTrue(report.ledgers().get("fox").stream().anyMatch(l -> l.key().equals("ledger.vassalLoot") && l.gold() == 150));
        assertTrue(report.ledgers().get("owl").stream().anyMatch(l -> l.key().equals("ledger.vassalLootLost") && l.gold() == -150));
    }

    @Test
    void anEmptyProtectedCastleSaysWhyInsteadOfNobodyWasThere() {
        TestWorld w = TestWorld.meadow();
        w.s.balance.peaceTurns = 0;
        w.s.balance.castleProtectedUntilTurn = 9;
        w.kingdom("fox", 100);
        w.kingdom("owl", 100);
        Settlement castle = w.castle("owl", 6, 6);
        Unit knight = w.unit("fox", UnitType.KNIGHT, 5, 6);
        w.order("fox", new Order.Attack(knight.id, castle.pos));
        var report = w.endTurn();
        assertEquals(p(5, 6), knight.pos);
        assertEquals("owl", castle.owner);
        var news = report.events().stream().filter(e -> e.key().equals("chronicle.attackCastleProtected"))
                .findFirst().orElseThrow();
        assertEquals(List.of("fox"), news.visibleTo());
        assertEquals(9, news.params().get("lastTurn"));
        assertTrue(report.events().stream().noneMatch(e -> e.key().equals("chronicle.attackNothing")));
    }

    @Test
    void beatingTheGuardOfAProtectedCastleAlsoSaysWhyTheArmyStaysOut() {
        TestWorld w = TestWorld.meadow();
        w.s.balance.peaceTurns = 0;
        w.s.balance.castleProtectedUntilTurn = 9;
        w.kingdom("fox", 100);
        w.kingdom("owl", 100);
        Settlement castle = w.castle("owl", 6, 6);
        // a knight against a settler: the attacker always wins
        Unit knight = w.unit("fox", UnitType.KNIGHT, 5, 6);
        w.unit("owl", UnitType.SETTLER, 6, 6);
        w.order("fox", new Order.Attack(knight.id, castle.pos));
        var report = w.endTurn();
        assertEquals(p(5, 6), knight.pos, "the castle is protected: the army stays out");
        assertTrue(report.events().stream().anyMatch(e -> e.key().equals("chronicle.attackCastleProtected")));
    }

    @Test
    void attackingASettlementInTheOpeningPeaceSaysItIsPeace() {
        TestWorld w = TestWorld.meadow();
        w.s.balance.peaceTurns = 5;
        w.kingdom("fox", 100);
        w.kingdom("owl", 100);
        Settlement village = w.village("owl", 6, 6);
        Unit knight = w.unit("fox", UnitType.KNIGHT, 5, 6);
        w.order("fox", new Order.Attack(knight.id, village.pos));
        var report = w.endTurn();
        assertEquals("owl", village.owner);
        assertTrue(report.events().stream().anyMatch(e -> e.key().equals("chronicle.attackAtPeace")
                && "owl".equals(e.params().get("target"))));
        assertTrue(report.events().stream().noneMatch(e -> e.key().equals("chronicle.attackNothing")));
    }

    @Test
    void anOverlordAndItsVassalAreAtPeace() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 100);
        Kingdom owl = w.kingdom("owl", 100);
        owl.overlord = "fox";
        Settlement castle = w.castle("owl", 6, 6);
        Settlement village = w.village("owl", 6, 2);
        Unit knight = w.unit("fox", UnitType.KNIGHT, 5, 6);
        Unit archer = w.unit("fox", UnitType.ARCHER, 5, 2);
        Unit spear = w.unit("owl", UnitType.SPEARMAN, 9, 9);
        Unit foxGuard = w.unit("fox", UnitType.SPEARMAN, 9, 8);
        assertTrue(w.s.atPeace("fox", "owl"));
        w.order("fox", new Order.Move(knight.id, List.of(castle.pos)));
        w.order("fox", new Order.Attack(archer.id, village.pos));
        w.order("owl", new Order.Attack(spear.id, foxGuard.pos));
        var report = w.endTurn();
        assertEquals(p(5, 6), knight.pos, "the overlord's army stays out of the vassal's castle");
        assertEquals("owl", village.owner, "the vassal's villages are safe from its overlord");
        assertTrue(w.alive(foxGuard), "the vassal may not attack its overlord");
        assertTrue(report.events().stream().anyMatch(e -> e.key().equals("chronicle.attackAtPeace")));
        assertEquals("fox", owl.overlord);
    }

    @Test
    void buyingFreedomEndsThePeace() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 100);
        Kingdom owl = w.kingdom("owl", 1000);
        owl.overlord = "fox";
        w.order("owl", new Order.BuyFreedom());
        w.endTurn();
        assertNull(owl.overlord);
        assertFalse(w.s.atPeace("fox", "owl"));
    }

    @Test
    void olderGamesKeepTheWeakVassal() {
        Balance old = Balance.forVersion(7);
        assertEquals(0, old.vassalLootPercent);
        assertFalse(old.vassalPeace);
        TestWorld w = TestWorld.meadow().war();
        w.s.balance.vassalPeace = false;
        w.s.balance.vassalLootPercent = 0;
        w.kingdom("fox", 100);
        Kingdom owl = w.kingdom("owl", 100);
        owl.overlord = "fox";
        Settlement village = w.village("owl", 6, 2);
        Unit archer = w.unit("fox", UnitType.ARCHER, 5, 2);
        assertFalse(w.s.atPeace("fox", "owl"));
        w.order("fox", new Order.Attack(archer.id, village.pos));
        w.endTurn();
        assertEquals("fox", village.owner);
    }
}
