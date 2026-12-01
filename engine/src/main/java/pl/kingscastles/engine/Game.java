package pl.kingscastles.engine;

import pl.kingscastles.engine.ai.ComputerKing;
import pl.kingscastles.engine.map.MapGenerator;
import pl.kingscastles.engine.model.Enums.Controller;
import pl.kingscastles.engine.model.GameState;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.model.Pos;
import pl.kingscastles.engine.model.Settlement;
import pl.kingscastles.engine.model.Unit;
import pl.kingscastles.engine.model.UnitType;
import pl.kingscastles.engine.order.Order;
import pl.kingscastles.engine.order.OrderValidator;
import pl.kingscastles.engine.order.OrderValidator.Problem;
import pl.kingscastles.engine.turn.Happiness;
import pl.kingscastles.engine.turn.TurnReport;
import pl.kingscastles.engine.turn.TurnResolver;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Entry point of the engine: create a game, collect orders during a turn, resolve the turn.
 * The server keeps one Game per room; the turn timer lives in the server.
 */
public class Game {

    /** The seven kingdoms of the Land of Seven Rivers, in the order seats are filled. Every game has all seven. */
    public record KingdomPreset(String id, String name, String color, String castle, String village) {
    }

    public static final List<KingdomPreset> PRESETS = List.of(
            new KingdomPreset("fox", "Fox", "#e0414b", "Foxhold", "Oakvale"),
            new KingdomPreset("owl", "Owl", "#3f6fe0", "Owlspire", "Mistbrook"),
            new KingdomPreset("bear", "Bear", "#8e44c9", "Bearden", "Honeyfield"),
            new KingdomPreset("stag", "Stag", "#e8b923", "Stagcrest", "Fernwood"),
            new KingdomPreset("turtle", "Turtle", "#14a89a", "Shellmoor", "Reedbank"),
            new KingdomPreset("raven", "Raven", "#4a4a6a", "Ravenrock", "Ashford"),
            new KingdomPreset("wolf", "Wolf", "#f08a24", "Wolfgate", "Pinecross"));

    /** One seat at the table: a child (HUMAN) or a computer king with its level. */
    public record Seat(String playerName, Controller controller) {
    }

    /**
     * A new game. {@code seats} lists 1 to 7 seats in kingdom order; the remaining kingdoms are
     * played by the computer at {@code fillLevel}.
     */
    public record Setup(long seed, int maxTurns, List<Seat> seats, Controller fillLevel, Balance balance) {
        public Setup {
            if (seats.isEmpty() || seats.size() > MapGenerator.KINGDOMS) {
                throw new IllegalArgumentException("A game has 1 to 7 seats");
            }
            if (fillLevel == Controller.HUMAN) {
                throw new IllegalArgumentException("Free seats are filled by the computer");
            }
            seats = List.copyOf(seats);
        }

        public Setup(long seed, int maxTurns, List<Seat> seats) {
            this(seed, maxTurns, seats, Controller.AI_ADVANCED, new Balance());
        }
    }

    private final GameState state;
    private final Map<String, List<Order>> pending = new HashMap<>();
    private final Map<String, List<Order>> autopilotOrders = new HashMap<>();
    /** Children who gave orders or pressed Ready this turn. */
    private final Set<String> present = new HashSet<>();

    private Game(GameState state) {
        this.state = state;
    }

    public static Game create(Setup setup) {
        int n = MapGenerator.KINGDOMS;
        MapGenerator.Layout layout = MapGenerator.generate(setup.seed());
        Balance b = setup.balance();
        GameState s = new GameState(setup.seed(), b, layout.map(), setup.maxTurns());
        List<Pos> taken = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            KingdomPreset p = PRESETS.get(i);
            Seat seat = i < setup.seats().size()
                    ? setup.seats().get(i)
                    : new Seat("Computer", setup.fillLevel());
            Kingdom k = new Kingdom(p.id(), p.name(), p.color(), seat.controller());
            k.playerName = seat.playerName();
            k.gold = b.startGold;
            k.food = b.startFood;
            s.kingdoms.put(k.id, k);
            Pos castle = layout.castles().get(i);
            Pos village = layout.villages().get(i);
            s.settlements.add(new Settlement(s.newId(), p.castle(), castle, true, k.id, b.startCastleFamilies));
            s.settlements.add(new Settlement(s.newId(), p.village(), village, false, k.id, b.startVillageFamilies));
            s.units.add(new Unit(s.newId(), k.id, UnitType.SPEARMAN, castle));
            taken.add(castle);
            taken.add(village);
        }
        MapGenerator.placeRuins(setup.seed(), s.map, taken, n);
        if (b.happinessPoints) {
            // the people's points are known from the first turn (older games started with a plain "fine")
            for (Kingdom k : s.kingdoms.values()) {
                Happiness.update(s, k, false, (st, t) -> st.buildings.contains(t));
            }
        }
        return new Game(s);
    }

    /** Wraps a state loaded from the save file. */
    public static Game of(GameState state) {
        return new Game(state);
    }

    public GameState state() {
        return state;
    }

    /**
     * Replaces a kingdom's orders for this turn (players can change their mind until time runs out).
     * Returns the problems found; when there are any, the previous orders stay.
     */
    public synchronized List<Problem> submit(String kingdomId, List<Order> orders) {
        List<Problem> problems = OrderValidator.validate(state, kingdomId, orders);
        if (problems.isEmpty()) {
            pending.put(kingdomId, List.copyOf(orders));
            present.add(kingdomId);
        }
        return problems;
    }

    /** A child pressed Ready (maybe without orders): they are here, not absent. */
    public synchronized void markPresent(String kingdomId) {
        present.add(kingdomId);
    }

    public synchronized Set<String> presentPlayers() {
        return Set.copyOf(present);
    }

    public synchronized List<Order> ordersOf(String kingdomId) {
        return pending.getOrDefault(kingdomId, List.of());
    }

    /**
     * Ends the turn: computer kings (and absent players on autopilot) choose their orders,
     * then everyone's orders are carried out together.
     */
    public synchronized TurnReport endTurn() {
        for (Kingdom k : state.kingdoms.values()) {
            if (!k.isHuman()) {
                pending.put(k.id, ComputerKing.orders(state, k.id, k.controller));
            } else if (k.autopilot && !pending.containsKey(k.id)) {
                // played gently by the computer; an empty list keeps the player counted as absent
                List<Order> auto = ComputerKing.orders(state, k.id, Controller.AI_BEGINNER);
                autopilotOrders.put(k.id, auto);
            }
        }
        Map<String, List<Order>> all = new HashMap<>(pending);
        autopilotOrders.forEach(all::putIfAbsent);
        autopilotOrders.clear();
        TurnReport report = TurnResolver.resolve(state, all, new HashSet<>(present));
        present.clear();
        pending.clear();
        return report;
    }
}
