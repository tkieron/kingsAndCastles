package pl.kingscastles.engine;

import org.junit.jupiter.api.Test;
import pl.kingscastles.engine.model.HappinessLine;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.turn.Scoring;

import static org.junit.jupiter.api.Assertions.*;

class EmpireTest {

    /** fox: a castle and a village far apart (2 × 25 fields), on a 30 × 20 meadow. */
    private static TestWorld world() {
        TestWorld w = new TestWorld(30, 20);
        w.kingdom("fox", 0);
        w.castle("fox", 3, 3);
        w.village("fox", 9, 3);
        return w;
    }

    private static int line(Kingdom k, String key) {
        return k.happinessLines.stream().filter(l -> l.key().equals(key)).mapToInt(HappinessLine::points).sum();
    }

    @Test
    void anOrdinaryKingdomGetsNothing() {
        TestWorld w = world();
        w.endTurn();
        Kingdom fox = w.s.kingdom("fox");
        assertEquals(50, fox.fields);
        assertEquals(0, fox.empireLevel);
        assertEquals(0, line(fox, "happy.bigKingdom") + line(fox, "happy.empire"));
    }

    @Test
    void aThirdSettlementMakesABigKingdomAndAFourthAnEmpire() {
        TestWorld w = world();
        w.village("fox", 15, 3);
        w.endTurn();
        Kingdom fox = w.s.kingdom("fox");
        assertEquals(75, fox.fields);
        assertEquals(1, fox.empireLevel);
        assertEquals(w.s.balance.happyBigKingdom, line(fox, "happy.bigKingdom"));
        assertTrue(w.lastReport.events().stream().anyMatch(e -> e.key().equals("chronicle.bigKingdomBecame")));

        int before = Scoring.prestige(w.s, "fox");
        w.village("fox", 21, 3);
        assertEquals(before + w.s.balance.prestigeEmpire - w.s.balance.prestigeBigKingdom
                + w.s.balance.prestigePerSettlement + 3 * w.s.balance.prestigePerFamily, Scoring.prestige(w.s, "fox"));
        w.endTurn();
        assertEquals(2, fox.empireLevel);
        assertEquals(w.s.balance.happyEmpire, line(fox, "happy.empire"));
        assertTrue(w.lastReport.events().stream().anyMatch(e -> e.key().equals("chronicle.empireBecame")));
    }

    @Test
    void losingLandEndsTheEmpire() {
        TestWorld w = world();
        var v = w.village("fox", 15, 3);
        w.endTurn();
        assertEquals(1, w.s.kingdom("fox").empireLevel);
        w.kingdom("owl", 0);
        v.owner = "owl";
        w.endTurn();
        assertEquals(0, w.s.kingdom("fox").empireLevel);
        assertTrue(w.lastReport.events().stream().anyMatch(e -> e.key().equals("chronicle.empireShrank")));
    }

    @Test
    void olderGamesDoNotCountTheLand() {
        Balance old = Balance.forVersion(9);
        assertEquals(0, old.bigKingdomFields);
        assertEquals(0, old.empireFields);
        TestWorld w = world();
        w.s.balance.bigKingdomFields = 0;
        w.s.balance.empireFields = 0;
        w.village("fox", 15, 3);
        w.endTurn();
        assertEquals(0, w.s.kingdom("fox").empireLevel);
        assertEquals(0, w.s.kingdom("fox").fields);
    }
}
