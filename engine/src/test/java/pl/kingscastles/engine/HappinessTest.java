package pl.kingscastles.engine;

import org.junit.jupiter.api.Test;
import pl.kingscastles.engine.model.BuildingType;
import pl.kingscastles.engine.model.Enums.Controller;
import pl.kingscastles.engine.model.Enums.Mood;
import pl.kingscastles.engine.model.Enums.TaxRate;
import pl.kingscastles.engine.model.HappinessLine;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.model.Settlement;
import pl.kingscastles.engine.model.UnitType;
import pl.kingscastles.engine.order.Order;
import pl.kingscastles.engine.order.OrderValidator;
import pl.kingscastles.engine.turn.Happiness;
import pl.kingscastles.engine.turn.TurnReport;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class HappinessTest {

    private static int points(Kingdom k, String key) {
        return k.happinessLines.stream().filter(l -> l.key().equals(key)).mapToInt(HappinessLine::points).sum();
    }

    @Test
    void taxSetsThePoints() {
        for (TaxRate rate : TaxRate.values()) {
            TestWorld w = TestWorld.meadow();
            Kingdom fox = w.kingdom("fox", 100);
            w.castle("fox", 5, 5);
            w.order("fox", new Order.SetTax(rate));
            w.endTurn();
            int expected = switch (rate) {
                case LOW -> 1;
                case MEDIUM -> 0;
                case HIGH -> -2;
            };
            assertEquals(expected, fox.happiness, rate.name());
            assertEquals(rate == TaxRate.HIGH ? Mood.SAD : Mood.NORMAL, fox.mood, rate.name());
        }
    }

    @Test
    void everyBuildingForThePeopleAddsAPointAndNewOnesCountAtOnce() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 500);
        Settlement castle = w.castle("fox", 5, 5);
        Settlement village = w.village("fox", 10, 5);
        castle.buildings.add(BuildingType.MARKET);
        castle.buildings.add(BuildingType.WALLS);
        castle.buildings.add(BuildingType.TREASURY);   // for the king's purse: no point
        castle.buildings.add(BuildingType.BARRACKS);   // for the army: no point
        village.buildings.add(BuildingType.MARKET);
        village.buildings.add(BuildingType.FARM);      // food, not a point
        w.order("fox", new Order.Build(village.id, BuildingType.INN));   // built this turn: counts already
        w.endTurn();

        assertEquals(1, points(fox, "happy.tax"));
        assertEquals(4, points(fox, "happy.building"), "2 markets, walls and the new inn");
        assertEquals(5, fox.happiness);
        assertEquals(Mood.HAPPY, fox.mood);
        HappinessLine markets = fox.happinessLines.stream()
                .filter(l -> l.key().equals("happy.building") && l.params().get("building") == BuildingType.MARKET)
                .findFirst().orElseThrow();
        assertEquals(2, markets.points());
        assertEquals(2, markets.params().get("n"));
    }

    @Test
    void theFinishedPalaceCountsToo() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 100);
        w.castle("fox", 5, 5);
        fox.palaceDone = true;
        w.endTurn();
        assertEquals(2, fox.happiness);
    }

    @Test
    void tooManySoldiersMakePeopleSad() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 500);
        w.castle("fox", 5, 5).families = 4;   // 4 families accept 2 soldiers calmly
        w.unit("fox", UnitType.SPEARMAN, 1, 1);
        w.unit("fox", UnitType.SPEARMAN, 2, 1);
        w.unit("fox", UnitType.SETTLER, 3, 1);     // a settler is not a soldier
        w.endTurn();
        assertEquals(0, points(fox, "happy.army"));
        assertEquals(1, fox.happiness);

        w.unit("fox", UnitType.KNIGHT, 4, 1);
        w.unit("fox", UnitType.ARCHER, 5, 1);
        w.unit("fox", UnitType.RAM, 6, 1);
        w.endTurn();
        HappinessLine army = fox.happinessLines.stream().filter(l -> l.key().equals("happy.army")).findFirst().orElseThrow();
        assertEquals(-3, army.points());
        assertEquals(5, army.params().get("units"));
        assertEquals(2, army.params().get("calm"));
        assertEquals(-2, fox.happiness);
        assertEquals(Mood.SAD, fox.mood);
    }

    @Test
    void hungerTakesTwoPoints() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 100);
        w.castle("fox", 5, 5);
        for (int x = 4; x <= 6; x++) {
            for (int y = 4; y <= 6; y++) {
                w.terrain(x, y, pl.kingscastles.engine.model.Terrain.FOREST);
            }
        }
        fox.food = 0;
        w.endTurn();
        assertEquals(-2, points(fox, "happy.hunger"));
        assertEquals(-1, fox.happiness);
    }

    @Test
    void sadPeopleSendNobodyToTheArmyButASettlerMayGo() {
        TestWorld w = TestWorld.meadow();
        Kingdom fox = w.kingdom("fox", 500);
        Settlement castle = w.castle("fox", 5, 5);
        castle.buildings.add(BuildingType.BARRACKS);
        w.order("fox", new Order.SetTax(TaxRate.HIGH));
        w.endTurn();
        assertEquals(Mood.SAD, fox.mood);
        assertTrue(Happiness.noNewSoldiers(w.s, fox));

        for (UnitType t : List.of(UnitType.SPEARMAN, UnitType.ARCHER, UnitType.KNIGHT, UnitType.RAM)) {
            assertEquals(List.of(new OrderValidator.Problem(0, "error.peopleSad")),
                    OrderValidator.validate(w.s, "fox", List.of(new Order.Recruit(castle.id, t))), t.name());
        }
        assertTrue(OrderValidator.validate(w.s, "fox", List.of(new Order.Recruit(castle.id, UnitType.SETTLER))).isEmpty());

        // a lower tax cheers them up at the end of the turn, and the army may grow again
        w.order("fox", new Order.SetTax(TaxRate.LOW));
        TurnReport r = w.endTurn();
        assertEquals(Mood.NORMAL, fox.mood);
        assertTrue(r.events().stream().anyMatch(e -> e.key().equals("chronicle.mood.NORMAL") && e.visibleFor("fox")));
        assertTrue(OrderValidator.validate(w.s, "fox", List.of(new Order.Recruit(castle.id, UnitType.KNIGHT))).isEmpty());
    }

    @Test
    void aNewGameKnowsThePointsFromTheStart() {
        Game g = Game.create(new Game.Setup(7, 30, List.of(new Game.Seat("Ania", Controller.HUMAN))));
        Kingdom fox = g.state().kingdom("fox");
        assertEquals(1, fox.happiness, "low tax +1, no buildings, one spearman for six families");
        assertEquals(Mood.NORMAL, fox.mood);
        assertFalse(fox.happinessLines.isEmpty());
    }

    @Test
    void olderGamesKeepTheOldMood() {
        Balance old = Balance.forVersion(1);
        assertFalse(old.happinessPoints);
        Game g = Game.create(new Game.Setup(7, 30, List.of(new Game.Seat("Ania", Controller.HUMAN)),
                Controller.AI_BEGINNER, old));
        Kingdom fox = g.state().kingdom("fox");
        assertEquals(Mood.NORMAL, fox.mood);
        assertTrue(fox.happinessLines.isEmpty());

        g.endTurn();
        // the old rule: low tax alone made people happy, and sad people could still recruit
        assertEquals(Mood.HAPPY, fox.mood);
        fox.mood = Mood.SAD;
        int castle = g.state().castleOf("fox").orElseThrow().id;
        assertTrue(OrderValidator.validate(g.state(), "fox", List.of(new Order.Recruit(castle, UnitType.SPEARMAN))).isEmpty());
    }

    @Test
    void computerKingsKeepTheirPeopleContent() {
        Game g = Game.create(new Game.Setup(11, 60, List.of(new Game.Seat("Ania", Controller.HUMAN)),
                Controller.AI_PRO, new Balance()));
        int sad = 0;
        int all = 0;
        for (int turn = 0; turn < 40 && !g.state().finished; turn++) {
            g.endTurn();
            for (Kingdom k : g.state().kingdoms.values()) {
                if (!k.isHuman()) {
                    all++;
                    sad += k.mood == Mood.SAD ? 1 : 0;
                }
            }
        }
        // they train no more soldiers than the people accept and lower the tax when people are sad
        assertTrue(sad * 20 <= all, "sad in " + sad + " of " + all + " kingdom-turns");
    }
}
