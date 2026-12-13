package pl.kingscastles.engine;

import org.junit.jupiter.api.Test;
import pl.kingscastles.engine.ai.ComputerKing;
import pl.kingscastles.engine.model.Enums.Controller;
import pl.kingscastles.engine.model.Unit;
import pl.kingscastles.engine.model.UnitType;
import pl.kingscastles.engine.order.Order;
import pl.kingscastles.engine.order.OrderValidator;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static pl.kingscastles.engine.TestWorld.p;

/** The bolder computer kings of rules version 11 ({@code Balance.boldKings}), with armies walking twice as far. */
class BoldKingsTest {

    /** Fox (castle 2,5) with a guard and more soldiers beside it; owl (castle 13,5, village 9,8) with a guard and more. */
    private static TestWorld world(int foxSoldiers, int owlSoldiers) {
        TestWorld w = TestWorld.meadow().war();
        w.s.turn = 17;
        w.kingdom("fox", 0);
        w.kingdom("owl", 0);
        w.castle("fox", 2, 5);
        w.castle("owl", 13, 5);
        w.village("owl", 9, 8);
        w.unit("fox", UnitType.SPEARMAN, 2, 5);
        for (int i = 1; i < foxSoldiers; i++) {
            w.unit("fox", UnitType.SPEARMAN, 3, 3 + i);
        }
        w.unit("owl", UnitType.SPEARMAN, 13, 5);
        for (int i = 1; i < owlSoldiers; i++) {
            w.unit("owl", UnitType.SPEARMAN, 14, 2 + i);
        }
        return w;
    }

    private static List<Order> orders(TestWorld w, String kingdom, Controller level) {
        List<Order> out = ComputerKing.orders(w.s, kingdom, level);
        assertEquals(List.of(), OrderValidator.validate(w.s, kingdom, out));
        return out;
    }

    private static Optional<Order.Move> moveOf(List<Order> orders, Unit u) {
        return orders.stream().filter(o -> o instanceof Order.Move m && m.unitId() == u.id)
                .map(o -> (Order.Move) o).findFirst();
    }

    private static boolean marches(List<Order> orders) {
        return orders.stream().anyMatch(o -> o instanceof Order.Move || o instanceof Order.Attack);
    }

    @Test
    void newGamesHaveBoldKingsOlderGamesKeepTheCarefulOnes() {
        assertTrue(Balance.forVersion(Balance.VERSION).boldKings);
        assertFalse(Balance.forVersion(10).boldKings);
    }

    @Test
    void aSoldierMarchesWithAllFourOfItsFields() {
        TestWorld w = world(4, 1);
        Unit u = w.s.unitAt(p(3, 4)).orElseThrow();
        List<Order> orders = orders(w, "fox", Controller.AI_ADVANCED);
        Order.Move m = moveOf(orders, u).orElseThrow(() -> new AssertionError(orders.toString()));
        assertEquals(4, m.path().size(), orders.toString());
        assertTrue(moveOf(orders, w.s.unitAt(p(2, 5)).orElseThrow()).isEmpty(), "the guard stays in the castle");
    }

    @Test
    void anAdvancedKingAttacksANeighbourItMerelyOutnumbers() {
        // 4 against 3: a careful king waits for half as many again, a bold one goes
        assertTrue(marches(orders(world(4, 3), "fox", Controller.AI_ADVANCED)));
        assertFalse(marches(orders(ComputerWarTest.careful(world(4, 3)), "fox", Controller.AI_ADVANCED)));
        // but never against an equal or stronger neighbour
        assertFalse(marches(orders(world(4, 4), "fox", Controller.AI_ADVANCED)));
    }

    @Test
    void aBoldKingOnCampaignMarchesEveryTurnNotOnlyEveryOther() {
        TestWorld w = world(4, 1);
        w.s.turn = 17; // odd: a careful king builds on odd turns when it can
        w.s.kingdom("fox").gold = 500;
        w.s.settlements.get(0).buildings.add(pl.kingscastles.engine.model.BuildingType.MARKET);
        assertTrue(marches(orders(w, "fox", Controller.AI_ADVANCED)));
        TestWorld old = ComputerWarTest.careful(world(4, 1));
        old.s.kingdom("fox").gold = 500;
        assertFalse(marches(orders(old, "fox", Controller.AI_ADVANCED)), "a careful king builds this turn");
    }

    @Test
    void aProKingStartsItsCampaignWithASmallerGroup() {
        // turn 18: not a turn when a pro king writes to a neighbour about trade instead
        TestWorld three = world(3, 1);
        three.s.turn = 18;
        assertTrue(marches(orders(three, "fox", Controller.AI_PRO)));
        TestWorld two = world(2, 1);
        two.s.turn = 18;
        assertFalse(marches(orders(two, "fox", Controller.AI_PRO)), "one soldier beside the guard is not a campaign");
    }

    @Test
    void aBeginnerStillNeverMarchesOut() {
        assertFalse(marches(orders(world(4, 1), "fox", Controller.AI_BEGINNER)));
    }

    @Test
    void aCastleIsStormedWithHalfAsManySoldiersAgain() {
        TestWorld w = TestWorld.meadow().war();
        w.s.turn = 17;
        w.kingdom("fox", 0);
        w.kingdom("owl", 0);
        w.castle("fox", 2, 5);
        w.castle("owl", 12, 5);
        w.unit("fox", UnitType.SPEARMAN, 2, 5);
        Unit a = w.unit("fox", UnitType.SPEARMAN, 11, 5);
        w.unit("fox", UnitType.SPEARMAN, 11, 4);
        w.unit("owl", UnitType.SPEARMAN, 12, 5);
        w.unit("owl", UnitType.SPEARMAN, 15, 11);
        Order storm = new Order.Attack(a.id, p(12, 5));
        assertTrue(orders(w, "fox", Controller.AI_ADVANCED).contains(storm), "3 against 2");
        w.unit("owl", UnitType.SPEARMAN, 15, 9);
        assertFalse(orders(w, "fox", Controller.AI_ADVANCED).contains(storm), "3 against 3");
    }

    @Test
    void aBoldKingLooksForPreyAsFarAsItsArmiesWalk() {
        // the owl's only settlement is 15 fields from the fox's castle: beyond the careful kings' 10, within the bold 20
        TestWorld w = new TestWorld(24, 12).war();
        w.s.balance.eventChancePercent = 0;
        w.s.turn = 17;
        w.kingdom("fox", 0);
        w.kingdom("owl", 0);
        w.castle("fox", 2, 5);
        w.castle("owl", 17, 5);
        w.unit("fox", UnitType.SPEARMAN, 2, 5);
        for (int i = 1; i < 4; i++) {
            w.unit("fox", UnitType.SPEARMAN, 3, 3 + i);
        }
        w.unit("owl", UnitType.SPEARMAN, 17, 5);
        assertTrue(marches(orders(w, "fox", Controller.AI_ADVANCED)));
        w.s.balance.boldKings = false;
        assertFalse(marches(orders(w, "fox", Controller.AI_ADVANCED)));
    }
}
