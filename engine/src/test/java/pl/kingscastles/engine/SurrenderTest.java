package pl.kingscastles.engine;

import org.junit.jupiter.api.Test;
import pl.kingscastles.engine.ai.ComputerKing;
import pl.kingscastles.engine.model.Enums.Controller;
import pl.kingscastles.engine.model.Enums.TreatyType;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.model.UnitType;
import pl.kingscastles.engine.order.Order;
import pl.kingscastles.engine.order.OrderValidator;
import pl.kingscastles.engine.turn.Scoring;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class SurrenderTest {

    private static final Order ASK = new Order.ProposeTreaty("owl", TreatyType.SURRENDER);
    private static final Order YES = new Order.AcceptTreaty("fox", TreatyType.SURRENDER);

    /** fox's castle on the left, owl's on the right, a fox spearman standing on owl's land. */
    private static TestWorld world() {
        TestWorld w = TestWorld.meadow().war();
        w.kingdom("fox", 100);
        w.kingdom("owl", 200);
        w.castle("fox", 2, 5);
        w.castle("owl", 12, 5);
        w.unit("fox", UnitType.SPEARMAN, 10, 5);
        return w;
    }

    private static List<String> problems(TestWorld w, String kingdom, Order... orders) {
        return OrderValidator.validate(w.s, kingdom, List.of(orders)).stream().map(OrderValidator.Problem::key).toList();
    }

    @Test
    void anArmyOnTheEnemysLandMayAskItToGiveUp() {
        TestWorld w = world();
        assertEquals(List.of(), problems(w, "fox", ASK));
        w.order("fox", ASK).endTurn();
        assertTrue(w.s.proposals.stream().anyMatch(p -> p.from().equals("fox") && p.type() == TreatyType.SURRENDER));
        assertTrue(w.lastReport.events().stream().anyMatch(e -> e.key().equals("chronicle.surrenderDemanded")));
    }

    @Test
    void withoutASoldierOnTheirLandThereIsNothingToAsk() {
        TestWorld w = world();
        w.s.units.clear();
        assertEquals(List.of("error.surrenderNoArmy"), problems(w, "fox", ASK));
        // a settler is no threat
        w.unit("fox", UnitType.SETTLER, 11, 5);
        assertEquals(List.of("error.surrenderNoArmy"), problems(w, "fox", ASK));
        // standing next to their land is not enough either
        w.unit("fox", UnitType.KNIGHT, 9, 5);
        assertEquals(List.of("error.surrenderNoArmy"), problems(w, "fox", ASK));
    }

    @Test
    void onlyAnEnemyThatIsNobodysVassalCanBeAsked() {
        TestWorld w = world();
        w.s.turn = 1;
        w.s.balance.peaceTurns = 5;
        assertEquals(List.of("error.surrenderAtPeace"), problems(w, "fox", ASK));
        w.s.balance.peaceTurns = 0;

        w.kingdom("bear", 0);
        w.s.kingdom("owl").overlord = "bear";
        assertEquals(List.of("error.surrenderHasOverlord"), problems(w, "fox", ASK));

        w.s.kingdom("owl").overlord = null;
        w.s.kingdom("fox").overlord = "bear";
        assertEquals(List.of("error.surrenderYouAreVassal"), problems(w, "fox", ASK));
    }

    @Test
    void givingUpMakesAVassalThatKeepsItsGoldAndPaysNoTribute() {
        TestWorld w = world();
        w.order("fox", ASK).endTurn();
        int owlGold = w.s.kingdom("owl").gold;
        int prestigeBefore = Scoring.prestige(w.s, "fox");

        assertEquals(List.of(), problems(w, "owl", YES));
        w.order("owl", YES).endTurn();

        Kingdom owl = w.s.kingdom("owl");
        assertEquals("fox", owl.overlord);
        assertTrue(owl.surrendered);
        assertTrue(w.lastReport.events().stream().anyMatch(e -> e.key().equals("chronicle.surrendered")));
        // no loot and no tribute: owl's gold changes only by its own income
        assertTrue(w.lastReport.ledgers().get("owl").stream()
                .noneMatch(l -> l.key().equals("ledger.tributePaid") || l.key().equals("ledger.vassalLootLost")));
        assertTrue(owl.gold >= owlGold);
        // peace between overlord and vassal, prestige for a vassal, but no conquest
        assertTrue(w.s.atPeace("fox", "owl"));
        assertEquals(0, w.s.kingdom("fox").conquests);
        assertTrue(Scoring.prestige(w.s, "fox") >= prestigeBefore + w.s.balance.prestigePerVassal);
    }

    @Test
    void aVassalThatGaveUpCanBuyFreedom() {
        TestWorld w = world();
        w.order("fox", ASK).endTurn();
        w.order("owl", YES).endTurn();
        w.order("owl", new Order.BuyFreedom()).endTurn();
        Kingdom owl = w.s.kingdom("owl");
        assertNull(owl.overlord);
        assertFalse(owl.surrendered);
    }

    @Test
    void aCastleTakenByAnotherKingdomMakesAnOrdinaryVassalThatPays() {
        TestWorld w = world();
        w.order("fox", ASK).endTurn();
        w.order("owl", YES).endTurn();
        w.kingdom("bear", 0);
        w.unit("bear", UnitType.KNIGHT, 12, 6);
        w.order("bear", new Order.Move(w.s.unitsOf("bear").get(0).id, List.of(TestWorld.p(12, 5)))).endTurn();
        Kingdom owl = w.s.kingdom("owl");
        assertEquals("bear", owl.overlord);
        assertFalse(owl.surrendered);
        assertTrue(w.lastReport.ledgers().get("owl").stream().anyMatch(l -> l.key().equals("ledger.tributePaid")));
    }

    @Test
    void aKingdomCanGiveUpToOneOverlordOnly() {
        TestWorld w = world();
        w.kingdom("bear", 0);
        w.unit("bear", UnitType.SPEARMAN, 12, 7);
        w.order("fox", ASK).order("bear", new Order.ProposeTreaty("owl", TreatyType.SURRENDER)).endTurn();
        assertEquals(List.of("error.surrenderOnlyOne"),
                problems(w, "owl", YES, new Order.AcceptTreaty("bear", TreatyType.SURRENDER)));
    }

    @Test
    void askingIsTheDiplomacyMoveAndTheAnswerIsFree() {
        TestWorld w = world();
        w.s.balance.actionsPerTurn = 1;
        assertTrue(problems(w, "fox", ASK, new Order.SetTax(
                pl.kingscastles.engine.model.Enums.TaxRate.HIGH)).contains("error.oneKindPerTurn"));
        w.order("fox", ASK).endTurn();
        assertEquals(List.of(), problems(w, "owl", YES, new Order.SetTax(pl.kingscastles.engine.model.Enums.TaxRate.HIGH)));
    }

    @Test
    void anOfferNotAnsweredIsGoneNextTurn() {
        TestWorld w = world();
        w.order("fox", ASK).endTurn();
        w.endTurn();
        assertEquals(List.of("error.noSuchProposal"), problems(w, "owl", YES));
        assertNull(w.s.kingdom("owl").overlord);
    }

    @Test
    void olderGamesHaveNoSurrender() {
        assertFalse(Balance.forVersion(8).surrender);
        assertTrue(Balance.forVersion(Balance.VERSION).surrender);
        TestWorld w = world();
        w.s.balance.surrender = false;
        assertEquals(List.of("error.surrenderNotInThisGame"), problems(w, "fox", ASK));
    }

    @Test
    void computerKingsGiveUpOnlyToAMuchStrongerEnemy() {
        TestWorld w = world();
        w.s.balance.actionsPerTurn = 1;
        w.s.kingdom("owl").controller = Controller.AI_ADVANCED;
        w.order("fox", ASK).endTurn();
        // one fox soldier against one owl soldier: no
        w.unit("owl", UnitType.SPEARMAN, 13, 5);
        assertFalse(ComputerKing.orders(w.s, "owl", Controller.AI_ADVANCED).contains(YES));
        // two against one: an advanced king gives up, a pro king does not
        w.unit("fox", UnitType.SPEARMAN, 10, 6);
        assertTrue(ComputerKing.orders(w.s, "owl", Controller.AI_ADVANCED).contains(YES));
        assertFalse(ComputerKing.orders(w.s, "owl", Controller.AI_PRO).contains(YES));
    }

    @Test
    void aStrongComputerKingAsksAWeakEnemyToGiveUp() {
        TestWorld w = world();
        w.s.balance.actionsPerTurn = 1;
        w.unit("fox", UnitType.SPEARMAN, 10, 6);
        // an army turn (even turns) keeps marching; a quieter turn asks
        w.s.turn = 12;
        assertFalse(ComputerKing.orders(w.s, "fox", Controller.AI_PRO).contains(ASK));
        w.s.turn = 9;
        List<Order> orders = ComputerKing.orders(w.s, "fox", Controller.AI_PRO);
        assertTrue(orders.contains(ASK), orders.toString());
    }

    @Test
    void answersInOneTurnNeverMakeACircleOfVassals() {
        // fox asks owl, bear asks fox, owl asks bear; everyone says yes in the same turn
        TestWorld w = world();
        w.kingdom("bear", 0);
        w.castle("bear", 7, 10);
        w.unit("bear", UnitType.SPEARMAN, 3, 6);
        w.unit("owl", UnitType.SPEARMAN, 8, 10);
        w.order("fox", ASK)
                .order("bear", new Order.ProposeTreaty("fox", TreatyType.SURRENDER))
                .order("owl", new Order.ProposeTreaty("bear", TreatyType.SURRENDER)).endTurn();
        assertEquals(3, w.s.proposals.size());
        w.order("owl", YES)
                .order("fox", new Order.AcceptTreaty("bear", TreatyType.SURRENDER))
                .order("bear", new Order.AcceptTreaty("owl", TreatyType.SURRENDER)).endTurn();
        // following the overlords always ends at a free kingdom
        for (Kingdom k : w.s.kingdoms.values()) {
            Kingdom at = k;
            for (int step = 0; at.overlord != null; step++) {
                assertTrue(step < w.s.kingdoms.size(), "a circle of vassals through " + k.id);
                at = w.s.kingdom(at.overlord);
            }
        }
        assertTrue(w.lastReport.events().stream().anyMatch(e -> e.key().equals("chronicle.surrenderTooLate")));
    }

    @Test
    void aChildAwayIsNeverGivenUpByTheComputer() {
        TestWorld w = world();
        w.s.kingdom("owl").autopilot = true;
        w.unit("fox", UnitType.SPEARMAN, 10, 6);
        w.unit("fox", UnitType.SPEARMAN, 10, 4);
        w.order("fox", ASK).endTurn();
        assertFalse(ComputerKing.orders(w.s, "owl", Controller.AI_BEGINNER).contains(YES));
    }

    @Test
    void sayingNoIsToldAsARefusal() {
        TestWorld w = world();
        w.order("fox", ASK).endTurn();
        w.order("owl", new Order.RejectTreaty("fox", TreatyType.SURRENDER)).endTurn();
        assertTrue(w.lastReport.events().stream().anyMatch(e -> e.key().equals("chronicle.surrenderRefused")));
        assertNull(w.s.kingdom("owl").overlord);
    }
}
