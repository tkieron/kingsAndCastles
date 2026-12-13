package pl.kingscastles.engine;

import org.junit.jupiter.api.Test;
import pl.kingscastles.engine.ai.ComputerKing;
import pl.kingscastles.engine.model.Enums.Controller;
import pl.kingscastles.engine.model.Pos;
import pl.kingscastles.engine.model.Unit;
import pl.kingscastles.engine.model.UnitType;
import pl.kingscastles.engine.order.Order;
import pl.kingscastles.engine.order.OrderValidator;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static pl.kingscastles.engine.TestWorld.p;

/**
 * How computer kings go to war: a guard at home, defence first, attacks only on weaker neighbours. These are the careful
 * kings and slower armies of games before rules version 11 (they must still replay the same); the bold kings of
 * version 11 are in {@link BoldKingsTest}.
 */
class ComputerWarTest {

    /** The movement and kings of rules version 10. */
    static TestWorld careful(TestWorld w) {
        w.s.balance.movePercent = 100;
        w.s.balance.boldKings = false;
        return w;
    }

    /** Fox (castle 2,5) with a guard and three soldiers; owl (castle 13,5, village 9,8) with one guard. */
    private static TestWorld world(int foxSoldiers, int owlSoldiers) {
        TestWorld w = careful(TestWorld.meadow().war());
        w.s.turn = 12;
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

    private static Unit at(TestWorld w, int x, int y) {
        return w.s.unitAt(p(x, y)).orElseThrow();
    }

    @Test
    void anAdvancedKingMarchesOnAWeakerNeighbourWithItsWholeMoveAndKeepsAGuardAtHome() {
        TestWorld w = world(4, 1);
        List<Order> orders = orders(w, "fox", Controller.AI_ADVANCED);
        assertTrue(moveOf(orders, at(w, 2, 5)).isEmpty(), "the guard stays in the castle: " + orders);
        Order.Move m = moveOf(orders, at(w, 3, 5)).orElseThrow(() -> new AssertionError(orders.toString()));
        assertEquals(2, m.path().size(), "a spearman walks both of its fields");
        Pos end = m.path().get(1);
        assertTrue(end.distance(p(9, 8)) < p(3, 5).distance(p(9, 8)), "towards the owl's village");
    }

    @Test
    void anAdvancedKingDoesNotAttackANeighbourItDoesNotClearlyOutnumber() {
        TestWorld w = world(4, 3);
        List<Order> orders = orders(w, "fox", Controller.AI_ADVANCED);
        assertTrue(orders.stream().noneMatch(o -> o instanceof Order.Move || o instanceof Order.Attack), orders.toString());
    }

    @Test
    void aBeginnerNeverMarchesOut() {
        TestWorld w = world(4, 1);
        List<Order> orders = orders(w, "fox", Controller.AI_BEGINNER);
        assertTrue(orders.stream().noneMatch(o -> o instanceof Order.Move || o instanceof Order.Attack), orders.toString());
    }

    @Test
    void aSoldierThatEndsNextToItsTargetAttacksInTheSameMove() {
        TestWorld w = world(4, 1);
        Unit scout = w.unit("fox", UnitType.SPEARMAN, 7, 8);
        List<Order> orders = orders(w, "fox", Controller.AI_ADVANCED);
        Order.Move m = moveOf(orders, scout).orElseThrow(() -> new AssertionError(orders.toString()));
        assertEquals(1, m.path().size());
        assertTrue(m.path().get(0).isNeighbour(p(9, 8)));
        assertTrue(orders.contains(new Order.Attack(scout.id, p(9, 8))), orders.toString());
    }

    @Test
    void defendingOurLandComesBeforeAnyConquest() {
        TestWorld w = world(4, 1);
        Unit intruder = w.unit("owl", UnitType.SPEARMAN, 4, 7);
        List<Order> orders = orders(w, "fox", Controller.AI_ADVANCED);
        // the soldier next to the intruder hits it, the others walk towards it instead of the owl's village
        Unit near = at(w, 3, 6);
        assertTrue(orders.contains(new Order.Attack(near.id, intruder.pos)), orders.toString());
        Order.Move m = moveOf(orders, at(w, 3, 4)).orElseThrow(() -> new AssertionError(orders.toString()));
        Pos end = m.path().get(m.path().size() - 1);
        assertTrue(end.distance(intruder.pos) < p(3, 4).distance(intruder.pos));
    }

    @Test
    void whenTheCastleIsEmptyAndEnemiesAreNearTheNearestSoldierGoesHome() {
        TestWorld w = world(1, 1);
        w.s.units.removeIf(u -> u.pos.equals(p(2, 5)));
        Unit away = w.unit("fox", UnitType.SPEARMAN, 6, 5);
        w.unit("fox", UnitType.SPEARMAN, 9, 2);
        w.unit("owl", UnitType.SPEARMAN, 2, 8);
        List<Order> orders = orders(w, "fox", Controller.AI_ADVANCED);
        Order.Move m = moveOf(orders, away).orElseThrow(() -> new AssertionError(orders.toString()));
        assertEquals(2, m.path().size());
        assertEquals(2, m.path().get(1).distance(p(2, 5)), "two fields closer to the castle");
    }

    @Test
    void aProKingWaitsForAGroupBeforeItsCampaign() {
        TestWorld small = world(3, 1);
        assertTrue(orders(small, "fox", Controller.AI_PRO).stream().noneMatch(o -> o instanceof Order.Move));
        TestWorld big = world(4, 1);
        assertTrue(orders(big, "fox", Controller.AI_PRO).stream().anyMatch(o -> o instanceof Order.Move));
    }

    @Test
    void someoneElsesVassalIsLeftAlone() {
        TestWorld w = world(4, 1);
        w.kingdom("cat", 0);
        w.castle("cat", 14, 11);
        w.s.kingdom("owl").overlord = "cat";
        List<Order> orders = orders(w, "fox", Controller.AI_ADVANCED);
        assertTrue(orders.stream().noneMatch(o -> o instanceof Order.Move || o instanceof Order.Attack), orders.toString());
    }

    @Test
    void aCastleIsStormedOnlyWithTwiceTheSoldiers() {
        // the owl has only a castle, guarded by one soldier
        TestWorld w = careful(TestWorld.meadow().war());
        w.s.turn = 12;
        w.kingdom("fox", 0);
        w.kingdom("owl", 0);
        w.castle("fox", 2, 5);
        w.castle("owl", 12, 5);
        w.unit("fox", UnitType.SPEARMAN, 2, 5);
        Unit a = w.unit("fox", UnitType.SPEARMAN, 11, 5);
        w.unit("fox", UnitType.SPEARMAN, 11, 4);
        w.unit("owl", UnitType.SPEARMAN, 12, 5);
        Order storm = new Order.Attack(a.id, p(12, 5));
        List<Order> first = orders(w, "fox", Controller.AI_ADVANCED);
        assertTrue(first.contains(storm), "3 against 1: " + first);
        w.unit("owl", UnitType.SPEARMAN, 15, 11);
        // 3 against 2: the castle is left in peace, the soldiers go after the owl's other soldier instead
        List<Order> second = orders(w, "fox", Controller.AI_ADVANCED);
        assertFalse(second.contains(storm), "3 against 2: " + second);
    }
}
