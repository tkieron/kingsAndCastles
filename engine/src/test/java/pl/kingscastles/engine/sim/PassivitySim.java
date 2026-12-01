package pl.kingscastles.engine.sim;

import pl.kingscastles.engine.Balance;
import pl.kingscastles.engine.Game;
import pl.kingscastles.engine.ai.ComputerKing;
import pl.kingscastles.engine.model.Enums.Controller;
import pl.kingscastles.engine.model.Enums.Mood;
import pl.kingscastles.engine.model.GameState;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.order.Order;
import pl.kingscastles.engine.turn.ChronicleEvent;
import pl.kingscastles.engine.turn.Happiness;
import pl.kingscastles.engine.turn.TurnReport;

import java.util.*;
import java.util.function.Consumer;

/** Not a test: how much computer kings of each level fight, and which rules hold them back. */
public class PassivitySim {
    static final Controller[] LEVELS = {Controller.AI_BEGINNER, Controller.AI_ADVANCED, Controller.AI_PRO};

    static class Stat {
        double soldiers10, soldiers20, soldiers30, calm20; int n10, n20, n30;
        int kTurns, armyTurns, attackOrders, moveOrders, recruitOrders, sadTurns;
        int battlesStarted, battlesWon, villagesTaken, castlesTaken, villagesLost, castlesLost, attackedTimes;
        int kingdoms, vassalEnd, surrendered;
    }

    public static void main(String[] a) {
        int seeds = Integer.getInteger("seeds", 30), turns = 40;
        Map<String, Consumer<Balance>> variants = new LinkedHashMap<>();
        variants.put("aktualna (v10)", b -> { });
        variants.put("bez kary za wojsko", b -> b.familiesPerSoldier = 0);
        variants.put("bez pokoju/ochrony", b -> { b.peaceTurns = 0; b.castleProtectedUntilTurn = 0; });
        variants.put("stara ekonomia+bez zadowolenia (v1)", b -> { });
        String only = System.getProperty("only");
        for (var v : variants.entrySet()) {
            if (only != null && !v.getKey().startsWith(only)) continue;
            Map<Controller, Stat> st = new EnumMap<>(Controller.class);
            for (Controller c : LEVELS) st.put(c, new Stat());
            Map<String, Integer> reasons = new TreeMap<>();
            for (int seed = 1; seed <= seeds; seed++) {
                Balance b = Balance.forVersion(v.getKey().contains("v1)") ? 1 : Balance.VERSION);
                v.getValue().accept(b);
                List<Controller> lineup = new ArrayList<>(List.of(Controller.AI_PRO, Controller.AI_ADVANCED,
                        Controller.AI_BEGINNER, Controller.AI_ADVANCED, Controller.AI_PRO, Controller.AI_BEGINNER,
                        Controller.AI_ADVANCED));
                Collections.rotate(lineup, seed);
                List<Game.Seat> seats = new ArrayList<>();
                for (Controller c : lineup) seats.add(new Game.Seat("ai", c));
                Game g = Game.create(new Game.Setup(seed, turns, seats, Controller.AI_ADVANCED, b));
                GameState s = g.state();
                for (Kingdom k : s.kingdoms.values()) st.get(k.controller).kingdoms++;
                while (!s.finished) {
                    for (Kingdom k : s.kingdoms.values()) {
                        Stat x = st.get(k.controller);
                        x.kTurns++;
                        if (k.mood == Mood.SAD) x.sadTurns++;
                        List<Order> os = ComputerKing.orders(s, k.id, k.controller);
                        boolean army = false;
                        for (Order o : os) {
                            if (o instanceof Order.Attack) { x.attackOrders++; army = true; }
                            if (o instanceof Order.Move) { x.moveOrders++; army = true; }
                            if (o instanceof Order.Recruit) { x.recruitOrders++; army = true; }
                        }
                        if (army) x.armyTurns++;
                        int sol = Happiness.soldiers(s, k.id);
                        if (s.turn == 10) { x.soldiers10 += sol; x.n10++; }
                        if (s.turn == 20) { x.soldiers20 += sol; x.calm20 += Happiness.calmSoldiers(s, k.id); x.n20++; }
                        if (s.turn == 30) { x.soldiers30 += sol; x.n30++; }
                    }
                    TurnReport r = g.endTurn();
                    for (ChronicleEvent e : r.events()) {
                        Map<String, Object> p = e.params();
                        switch (e.key()) {
                            case "chronicle.battle" -> {
                                Stat at = st.get(s.kingdom((String) p.get("attacker")).controller);
                                at.battlesStarted++;
                                if (Boolean.TRUE.equals(p.get("attackerWins"))) at.battlesWon++;
                                st.get(s.kingdom((String) p.get("defender")).controller).attackedTimes++;
                            }
                            case "chronicle.villageCaptured" -> {
                                st.get(s.kingdom((String) p.get("by")).controller).villagesTaken++;
                                st.get(s.kingdom((String) p.get("from")).controller).villagesLost++;
                            }
                            case "chronicle.castleCaptured" -> {
                                Object by = p.containsKey("by") ? p.get("by") : p.get("winner");
                                Object from = p.get("vassal");
                                if (by != null) st.get(s.kingdom((String) by).controller).castlesTaken++;
                                if (from != null) st.get(s.kingdom((String) from).controller).castlesLost++;
                            }
                            case "chronicle.surrendered" -> st.get(s.kingdom((String) p.get("vassal")).controller).surrendered++;
                            default -> { }
                        }
                    }
                }
                for (Kingdom k : s.kingdoms.values()) if (k.overlord != null) st.get(k.controller).vassalEnd++;
                reasons.merge(String.valueOf(s.winReason), 1, Integer::sum);
            }
            System.out.printf("%n=== %s, %d gier x %d tur, koniec: %s%n", v.getKey(), seeds, turns, reasons);
            System.out.println("poziom      | wojsko t10/t20/t30 | spokojne t20 | tury z ruchem wojska | smutne | rozkazy ataku/krol | bitwy rozp./krol (wygr.) | wioski zdob./str. | zamki zdob./str. | razy zaatakowany | wasalem na koncu | poddal sie");
            for (Controller c : LEVELS) {
                Stat x = st.get(c);
                double k = x.kingdoms;
                System.out.printf("%-11s | %.1f / %.1f / %.1f   | %.1f          | %4.0f%%               | %3.0f%%  | %.1f               | %.1f (%.0f%%)            | %.2f / %.2f       | %.2f / %.2f      | %.1f | %.0f%% | %.2f%n",
                        c, x.soldiers10 / x.n10, x.soldiers20 / x.n20, x.soldiers30 / Math.max(1, x.n30), x.calm20 / x.n20,
                        100.0 * x.armyTurns / x.kTurns, 100.0 * x.sadTurns / x.kTurns, x.attackOrders / k,
                        x.battlesStarted / k, x.battlesStarted == 0 ? 0 : 100.0 * x.battlesWon / x.battlesStarted,
                        x.villagesTaken / k, x.villagesLost / k, x.castlesTaken / k, x.castlesLost / k, x.attackedTimes / k, 100.0 * x.vassalEnd / k, x.surrendered / k);
            }
        }
    }
}
