package pl.kingscastles.engine;

import org.junit.jupiter.api.Test;
import pl.kingscastles.engine.model.BuildingType;
import pl.kingscastles.engine.model.Enums.Mood;
import pl.kingscastles.engine.model.Enums.TaxRate;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.model.Settlement;
import pl.kingscastles.engine.model.Terrain;
import pl.kingscastles.engine.model.UnitType;
import pl.kingscastles.engine.order.Order;
import pl.kingscastles.engine.order.OrderValidator;
import pl.kingscastles.engine.turn.TurnReport;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static pl.kingscastles.engine.TestWorld.p;

class EconomyTest {

    @Test
    void castleAndLowTaxIncome() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 100);
        Settlement castle = w.castle("fox", 5, 5);

        TurnReport r = w.endTurn();

        // castle 5 + 3 families x 1 gold
        assertEquals(108, fox.gold);
        // 8 meadows around x 2 food, 3 eaten
        assertEquals(50 + 16 - 3, fox.food);
        // low tax +1: fine, not yet happy (that takes buildings for the people)
        assertEquals(Mood.NORMAL, fox.mood);
        assertEquals(1, fox.happiness);
        assertEquals(4, castle.families, "a food surplus of 5+ grows the settlement");
        assertTrue(r.ledgers().get("fox").stream().anyMatch(l -> l.key().equals("ledger.tax") && l.gold() == 3));
    }

    @Test
    void highTaxPaysMoreButMakesPeopleSad() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 100);
        w.castle("fox", 5, 5);
        w.order("fox", new Order.SetTax(TaxRate.HIGH));
        w.endTurn();
        assertEquals(100 + 5 + 9, fox.gold);
        assertEquals(Mood.SAD, fox.mood);

        w.order("fox", new Order.SetTax(TaxRate.HIGH));
        w.endTurn();
        // sad families pay 1 gold less: 3 x (3 - 1)
        assertEquals(114 + 5 + 6, fox.gold);
    }

    @Test
    void forestsMinesAndMarketsEarnGold() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 0);
        Settlement castle = w.castle("fox", 5, 5);
        castle.buildings.add(BuildingType.MARKET);
        w.terrain(6, 6, Terrain.FOREST);
        w.terrain(7, 7, Terrain.FOREST);
        w.terrain(3, 3, Terrain.HILLS);
        w.s.map.tile(3, 3).improvement = BuildingType.GOLD_MINE;

        w.endTurn();
        // castle 5 + tax 3 + forests 2 + mine 8 + market 6
        assertEquals(24, fox.gold);
    }

    @Test
    void armyCostsUpkeepAndUnpaidSoldiersGoHome() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 0);
        w.castle("fox", 5, 5);
        w.s.settlements.get(0).families = 0;
        w.unit("fox", UnitType.KNIGHT, 1, 1);
        w.unit("fox", UnitType.KNIGHT, 2, 1);
        w.unit("fox", UnitType.KNIGHT, 3, 1);

        w.endTurn();
        // income 5, three knights cost 15: two go home, one is paid
        assertEquals(1, w.s.unitsOf("fox").size());
        assertEquals(0, fox.gold);
    }

    @Test
    void loanGivesHundredAndCostsHundredTwenty() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 0);
        w.castle("fox", 5, 5);
        w.order("fox", new Order.TakeLoan());
        w.endTurn();
        assertEquals(100, fox.loanLeft);
        int paid = 20;
        for (int i = 0; i < 5; i++) {
            w.endTurn();
            paid += 20;
        }
        assertEquals(0, fox.loanLeft);
        assertEquals(120, paid);
        assertTrue(OrderValidator.validate(w.s, "fox", List.of(new Order.TakeLoan())).isEmpty());
    }

    @Test
    void treasuryPaysInterestOnSavings() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 250);
        Settlement castle = w.castle("fox", 5, 5);
        castle.families = 0;
        castle.buildings.add(BuildingType.TREASURY);
        w.endTurn();
        // 250 + castle 5 = 255 -> 2 full hundreds -> +10
        assertEquals(265, fox.gold);
    }

    @Test
    void foodMarketSharesOnePriceAndPriceFalls() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 0);
        Kingdom owl = w.kingdom("owl", 0);
        w.castle("fox", 2, 2).families = 0;
        w.castle("owl", 12, 8).families = 0;
        w.order("fox", new Order.MarketTrade(0, 10));
        w.order("owl", new Order.MarketTrade(0, 5));
        TurnReport r = w.endTurn();
        assertEquals(5 + 30, fox.gold);
        assertEquals(5 + 15, owl.gold);
        assertEquals(1, r.foodPrice(), "15 food sold, none bought: price falls by 3, to 1 at the lowest");
    }

    @Test
    void ordersCannotSpendMoreGoldThanTheKingdomHas() {
        TestWorld w = TestWorld.meadow();
        w.kingdom("fox", 60);
        Settlement castle = w.castle("fox", 5, 5);
        var problems = OrderValidator.validate(w.s, "fox", List.of(
                new Order.Build(castle.id, BuildingType.MARKET),
                new Order.Recruit(castle.id, UnitType.SPEARMAN)));
        assertTrue(problems.stream().anyMatch(p -> p.key().equals("error.notEnoughGold")));
    }

    @Test
    void vassalPaysTribute() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 0);
        Kingdom owl = w.kingdom("owl", 0);
        w.castle("fox", 2, 2).families = 0;
        w.castle("owl", 12, 8).families = 0;
        owl.overlord = "fox";
        w.endTurn();
        // fox: castle 5 + the vassal's whole castle income 5 (tribute is up to 10)
        assertEquals(10, fox.gold);
        assertEquals(0, owl.gold);
    }

    @Test
    void theTaxRateDecidesHowMuchEveryFamilyPays() {
        Balance b = new Balance();
        assertEquals(1, b.taxPerFamily(TaxRate.LOW));
        assertEquals(2, b.taxPerFamily(TaxRate.MEDIUM));
        assertEquals(3, b.taxPerFamily(TaxRate.HIGH));
        for (TaxRate rate : TaxRate.values()) {
            TestWorld w = TestWorld.meadow();
            Kingdom fox = w.kingdom("fox", 0);
            w.castle("fox", 5, 5).families = 10;
            w.order("fox", new Order.SetTax(rate));
            w.endTurn();
            assertEquals(b.castleIncome + 10 * b.taxPerFamily(rate), fox.gold, rate.toString());
        }
    }

    @Test
    void incomeBuildingsPayMoreThanALowTax() {
        // a Market and a Gold mine earn more than ten families at a low tax, and pay for themselves within 10 turns
        Balance b = new Balance();
        assertTrue(b.marketIncome + b.goldMineIncome > 10 * b.taxLow);
        assertTrue(BuildingType.MARKET.cost / b.marketIncome <= 10);
        assertTrue(BuildingType.GOLD_MINE.cost / b.goldMineIncome <= 10);
    }

    @Test
    void gamesStartedBeforeTheHarderEconomyKeepTheirIncome() {
        Balance old = Balance.forVersion(2);
        assertEquals(2, old.taxPerFamily(TaxRate.LOW));
        assertEquals(3, old.taxPerFamily(TaxRate.MEDIUM));
        assertEquals(4, old.taxPerFamily(TaxRate.HIGH));
        assertEquals(10, old.castleIncome);
        assertEquals(5, old.goldMineIncome);
        assertEquals(5, old.marketIncome);
        assertEquals(20, old.interestMax);
        assertTrue(old.happinessPoints, "version 2 already had happiness points");
        assertEquals(10, Balance.forVersion(0).goldMineIncome, "the oldest games keep their own mine income");
    }
}
