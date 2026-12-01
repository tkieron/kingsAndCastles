package pl.kingscastles.engine;

import org.junit.jupiter.api.Test;
import pl.kingscastles.engine.model.Enums.TreatyType;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.model.Unit;
import pl.kingscastles.engine.model.UnitType;
import pl.kingscastles.engine.order.Order;

import pl.kingscastles.engine.turn.ChronicleEvent;
import pl.kingscastles.engine.turn.Scoring;
import pl.kingscastles.engine.turn.TurnReport;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static pl.kingscastles.engine.TestWorld.p;

class DiplomacyAndVictoryTest {

    @Test
    void aProposedPactIsAcceptedNextTurnAndStopsFighting() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 100);
        w.kingdom("owl", 100);
        w.order("fox", new Order.ProposeTreaty("owl", TreatyType.PACT));
        w.endTurn();
        assertEquals(1, w.s.proposals.size());

        w.order("owl", new Order.AcceptTreaty("fox", TreatyType.PACT));
        w.endTurn();
        assertTrue(w.s.hasTreaty("fox", "owl", TreatyType.PACT));
        assertFalse(w.s.hostile("fox", "owl"));

        Unit a = w.unit("fox", UnitType.KNIGHT, 2, 2);
        Unit b = w.unit("owl", UnitType.SPEARMAN, 3, 2);
        w.order("fox", new Order.Attack(a.id, b.pos));
        w.endTurn();
        assertTrue(w.alive(a));
        assertTrue(w.alive(b));
    }

    @Test
    void anUnansweredProposalExpires() {
        TestWorld w = TestWorld.meadow();
        w.kingdom("fox", 100);
        w.kingdom("owl", 100);
        w.order("fox", new Order.ProposeTreaty("owl", TreatyType.ALLIANCE));
        w.endTurn();
        w.endTurn();
        assertTrue(w.s.proposals.isEmpty());
    }

    @Test
    void breakingAnAllianceTakesTwoTurnsAndCostsPrestige() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 100);
        w.kingdom("owl", 100);
        w.order("fox", new Order.ProposeTreaty("owl", TreatyType.ALLIANCE));
        w.endTurn();
        w.order("owl", new Order.AcceptTreaty("fox", TreatyType.ALLIANCE));
        w.endTurn();
        assertTrue(w.s.allied("fox", "owl"));

        w.order("fox", new Order.BreakTreaty("owl", TreatyType.ALLIANCE));
        w.endTurn();
        assertEquals(1, fox.brokenPromises);
        assertTrue(w.s.allied("fox", "owl"), "still allies during the notice period");
        w.endTurn();
        w.endTurn();
        assertFalse(w.s.allied("fox", "owl"));
    }

    @Test
    void alliancesHaveAtMostThreeKingdoms() {
        TestWorld w = TestWorld.meadow();
        for (String k : List.of("fox", "owl", "bear", "stag")) {
            w.kingdom(k, 100);
        }
        w.order("fox", new Order.ProposeTreaty("owl", TreatyType.ALLIANCE),
                new Order.ProposeTreaty("bear", TreatyType.ALLIANCE),
                new Order.ProposeTreaty("stag", TreatyType.ALLIANCE));
        w.endTurn();
        w.order("owl", new Order.AcceptTreaty("fox", TreatyType.ALLIANCE));
        w.order("bear", new Order.AcceptTreaty("fox", TreatyType.ALLIANCE));
        w.order("stag", new Order.AcceptTreaty("fox", TreatyType.ALLIANCE));
        w.endTurn();
        assertEquals(2, w.s.alliesOf("fox").size());
        assertFalse(w.s.allied("fox", "stag"));
    }

    @Test
    void fourKingdomsUnderOneCrownWinsAtOnce() {
        TestWorld w = TestWorld.meadow();
        for (String k : List.of("fox", "owl", "bear", "stag", "wolf")) {
            w.kingdom(k, 0);
        }
        w.s.kingdom("owl").overlord = "fox";
        w.s.kingdom("bear").overlord = "fox";
        w.s.kingdom("stag").overlord = "fox";
        w.endTurn();
        assertTrue(w.s.finished);
        assertEquals("military", w.s.winReason);
        assertEquals("fox", w.s.winners.get(0));
    }

    @Test
    void alliesDoNotCountTowardsTheMilitaryWin() {
        TestWorld w = TestWorld.meadow();
        for (String k : List.of("fox", "owl", "bear", "stag")) {
            w.kingdom(k, 0);
        }
        w.s.kingdom("owl").overlord = "fox";
        w.s.kingdom("bear").overlord = "fox";
        w.s.treaties.add(new pl.kingscastles.engine.model.Treaty(TreatyType.ALLIANCE, "fox", "stag", 1, Integer.MAX_VALUE));
        w.endTurn();
        assertFalse(w.s.finished);
    }

    /** The palace rules of an older game, on a test world built with the current numbers. */
    private static void palaceRulesOf(TestWorld w, int version) {
        Balance old = Balance.forVersion(version);
        w.s.balance.palaceWins = old.palaceWins;
        w.s.balance.economicWinGold = old.economicWinGold;
        w.s.balance.palaceNews = old.palaceNews;
    }

    @Test
    void thePalaceNoLongerEndsTheGameItCountsInTheFinal() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 5000);
        w.kingdom("owl", 0);
        int before = Scoring.prestige(w.s, "fox");
        fox.palaceDone = true;
        assertEquals(before + 100, Scoring.prestige(w.s, "fox"));
        TurnReport r = w.endTurn();
        assertFalse(w.s.finished);
        assertTrue(r.events().stream().noneMatch(e -> e.key().equals("chronicle.nearEconomicWin")));
    }

    @Test
    void goldCountsOnePointForTwenty() {
        TestWorld w = TestWorld.meadow();
        w.kingdom("fox", 0);
        int none = Scoring.prestige(w.s, "fox");
        w.s.kingdom("fox").gold = 2000;
        assertEquals(none + 100, Scoring.prestige(w.s, "fox"));
    }

    @Test
    void vassalsAndConquestsGivePrestige() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 0);
        w.kingdom("owl", 0);
        int none = Scoring.prestige(w.s, "fox");
        w.s.kingdom("owl").overlord = "fox";
        fox.conquests = 2;
        assertEquals(none + 30 + 2 * 15, Scoring.prestige(w.s, "fox"));
    }

    @Test
    void olderGamesStillEndWithThePalaceAndTwoThousandGold() {
        Balance old = Balance.forVersion(6);
        assertTrue(old.palaceWins);
        assertEquals(50, old.prestigePalace);
        assertEquals(10, old.prestigeGoldPer);
        assertEquals(0, old.prestigePerVassal);
        assertEquals(0, old.prestigePerConquest);
        Balance now = Balance.forVersion(Balance.VERSION);
        assertFalse(now.palaceWins);

        TestWorld w = TestWorld.meadow();
        palaceRulesOf(w, 6);
        Kingdom fox = w.kingdom("fox", 1500);
        w.kingdom("owl", 0);
        fox.palaceDone = true;
        TurnReport r = w.endTurn();
        assertFalse(w.s.finished);
        // everyone hears how close fox is
        ChronicleEvent near = r.events().stream()
                .filter(e -> e.key().equals("chronicle.nearEconomicWin")).findFirst().orElseThrow();
        assertTrue(near.visibleTo().isEmpty(), "visible to all");
        assertEquals("fox", near.params().get("kingdom"));
        assertEquals(2000 - fox.gold, near.params().get("missing"));
        fox.gold = 2000;
        w.endTurn();
        assertTrue(w.s.finished);
        assertEquals("economic", w.s.winReason);
        ChronicleEvent over = w.lastReport.events().stream()
                .filter(e -> e.key().equals("chronicle.gameOver")).findFirst().orElseThrow();
        assertEquals(2000, over.params().get("gold"));
    }

    @Test
    void noWarningWithoutTheFinishedPalace() {
        TestWorld w = TestWorld.meadow();
        palaceRulesOf(w, 6);
        w.kingdom("fox", 1900);
        TurnReport r = w.endTurn();
        assertTrue(r.events().stream().noneMatch(e -> e.key().equals("chronicle.nearEconomicWin")));
    }

    @Test
    void gamesFromBeforeKeepNineHundredGoldAndNoPalaceNews() {
        Balance old = Balance.forVersion(4);
        assertEquals(900, old.economicWinGold);
        assertFalse(old.palaceNews);

        TestWorld w = TestWorld.meadow();
        palaceRulesOf(w, 4);
        Kingdom fox = w.kingdom("fox", 800);
        w.kingdom("owl", 0);
        fox.palaceDone = true;
        TurnReport r = w.endTurn();
        assertTrue(r.events().stream().noneMatch(e -> e.key().equals("chronicle.nearEconomicWin")));
        fox.gold = 900;
        w.endTurn();
        assertTrue(w.s.finished);
        assertEquals("economic", w.s.winReason);
    }

    @Test
    void afterTheLastTurnTheMostPrestigeWinsAloneEvenWithAllies() {
        TestWorld w = TestWorld.meadow();
        w.s.maxTurns = 1;
        w.kingdom("fox", 200);
        w.kingdom("owl", 10);
        w.kingdom("bear", 0);
        w.s.treaties.add(new pl.kingscastles.engine.model.Treaty(TreatyType.ALLIANCE, "fox", "bear", 1, Integer.MAX_VALUE));
        w.endTurn();
        assertTrue(w.s.finished);
        assertEquals("prestige", w.s.winReason);
        assertEquals(List.of("fox"), w.s.winners, "an ally does not share the win");
        ChronicleEvent over = w.lastReport.events().stream()
                .filter(e -> e.key().equals("chronicle.gameOver")).findFirst().orElseThrow();
        assertEquals("fox", over.params().get("winners"));
    }

    @Test
    void aTieInPrestigeGoesToMoreGoldAndSaysItWasATie() {
        TestWorld w = TestWorld.meadow();
        w.s.maxTurns = 1;
        int per = w.s.balance.prestigeGoldPer;
        w.kingdom("fox", 10 * per);
        w.kingdom("owl", 10 * per + per - 1);
        w.kingdom("bear", 0);
        w.endTurn();
        assertEquals(Scoring.prestige(w.s, "fox"), Scoring.prestige(w.s, "owl"), "same prestige");
        assertTrue(w.s.finished);
        assertEquals(List.of("owl"), w.s.winners);
        assertEquals("prestigeTie", w.s.winReason);
    }

    @Test
    void aFullTieGoesToTheFirstSeatOnly() {
        TestWorld w = TestWorld.meadow();
        w.s.maxTurns = 1;
        w.kingdom("fox", 50);
        w.kingdom("owl", 50);
        w.endTurn();
        assertEquals(List.of("fox"), w.s.winners);
        assertEquals("prestigeTie", w.s.winReason);
    }

    @Test
    void anOlderGameWithTwoRichPalacesStillHasOneWinner() {
        TestWorld w = TestWorld.meadow();
        palaceRulesOf(w, 6);
        Kingdom fox = w.kingdom("fox", 5000);
        Kingdom owl = w.kingdom("owl", 9000);
        fox.palaceDone = true;
        owl.palaceDone = true;
        w.s.treaties.add(new pl.kingscastles.engine.model.Treaty(TreatyType.ALLIANCE, "fox", "owl", 1, Integer.MAX_VALUE));
        w.endTurn();
        assertTrue(w.s.finished);
        assertEquals("economic", w.s.winReason);
        assertEquals(List.of("owl"), w.s.winners, "the one with more prestige, and the ally does not share it");
    }

    @Test
    void theMilitaryWinnerWinsAloneEvenWithAllies() {
        TestWorld w = TestWorld.meadow();
        for (String k : List.of("fox", "owl", "bear", "stag", "wolf")) {
            w.kingdom(k, 0);
        }
        w.s.kingdom("owl").overlord = "fox";
        w.s.kingdom("bear").overlord = "fox";
        w.s.kingdom("stag").overlord = "fox";
        w.s.treaties.add(new pl.kingscastles.engine.model.Treaty(TreatyType.ALLIANCE, "fox", "wolf", 1, Integer.MAX_VALUE));
        w.endTurn();
        assertEquals("military", w.s.winReason);
        assertEquals(List.of("fox"), w.s.winners);
    }

    @Test
    void absentPlayerGetsAnAutopilotAndComesBack() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 100);
        w.castle("fox", 5, 5);
        w.endTurn();
        w.endTurn();
        assertFalse(fox.autopilot);
        w.endTurn();
        assertTrue(fox.autopilot);
        w.order("fox", new Order.SetTax(pl.kingscastles.engine.model.Enums.TaxRate.MEDIUM));
        w.endTurn();
        assertFalse(fox.autopilot);
        assertEquals(p(5, 5), w.s.settlements.get(0).pos);
    }
}
