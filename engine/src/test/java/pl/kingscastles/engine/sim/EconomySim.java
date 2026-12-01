package pl.kingscastles.engine.sim;

import pl.kingscastles.engine.Balance;
import pl.kingscastles.engine.Game;
import pl.kingscastles.engine.model.Enums.Controller;
import pl.kingscastles.engine.model.Enums.TaxRate;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.order.Order;
import pl.kingscastles.engine.turn.TurnReport;

import java.util.*;

/** Not a test: run main() to print an economy report of many 60-turn games. */
public class EconomySim {
    static Balance balance() {
        Balance b = Balance.forVersion(Integer.getInteger("v", Balance.VERSION));
        for (String kv : System.getProperty("set", "").split(",")) {
            if (kv.isBlank()) continue;
            String[] p = kv.split("=");
            try { Balance.class.getField(p[0]).setInt(b, Integer.parseInt(p[1])); } catch (Exception e) { throw new RuntimeException(e); }
        }
        return b;
    }

    public static void main(String[] a) {
        int seeds = 30, turns = 60;
        for (String mode : List.of("idle-low", "idle-medium", "idle-high")) {
            Map<String, Long> src = new TreeMap<>();
            Map<String, Long> aiSrc = new TreeMap<>();
            long[] lazyGold = new long[turns + 1];
            long[] aiGold = new long[turns + 1];
            long[] lazyInc = new long[turns + 1];
            long[] aiInc = new long[turns + 1];
            Map<String, Integer> endings = new TreeMap<>();
            long endTurnSum = 0;
            int palaceDoneTurnSum = 0, palaceCount = 0;
            for (int seed = 1; seed <= seeds; seed++) {
                Game g = Game.create(new Game.Setup(seed, turns, List.of(new Game.Seat("Lazy", Controller.HUMAN)),
                        Controller.AI_ADVANCED, balance()));
                Map<String, Integer> palaceAt = new HashMap<>();
                int t = 0;
                while (!g.state().finished) {
                    t = g.state().turn;
                    if (t == 1 && !mode.equals("idle-low")) {
                        g.submit("fox", List.of(new Order.SetTax(mode.equals("idle-high") ? TaxRate.HIGH : TaxRate.MEDIUM)));
                    }
                    g.markPresent("fox");
                    TurnReport r = g.endTurn();
                    for (var e : r.ledgers().entrySet()) {
                        int inc = 0;
                        for (var l : e.getValue()) {
                            if (l.gold() > 0 && l.key().startsWith("ledger.") && !l.key().equals("ledger.loan")) {
                                (e.getKey().equals("fox") ? src : aiSrc).merge(l.key(), (long) l.gold(), Long::sum);
                                inc += l.gold();
                            }
                        }
                        if (e.getKey().equals("fox")) lazyInc[t] += inc; else aiInc[t] += inc;
                    }
                    for (Kingdom k : g.state().kingdoms.values()) {
                        if (k.palaceDone && !palaceAt.containsKey(k.id)) palaceAt.put(k.id, t);
                        if (k.id.equals("fox")) lazyGold[t] += k.gold; else aiGold[t] += k.gold;
                    }
                }
                endTurnSum += t;
                endings.merge(g.state().winReason + ":" + String.join(",", g.state().winners), 1, Integer::sum);
                for (int v : palaceAt.values()) { palaceDoneTurnSum += v; palaceCount++; }
            }
            System.out.println("=== " + mode + " (" + seeds + " games) avg end turn " + (endTurnSum / (double) seeds));
            System.out.println("endings " + endings);
            System.out.println("palaces done: " + palaceCount + " avg turn " + (palaceCount == 0 ? 0 : palaceDoneTurnSum / palaceCount));
            System.out.println("turn | lazy gold | lazy income | ai gold | ai income");
            for (int t : new int[]{1, 4, 9, 14, 19, 29, 39, 49, 59}) {
                System.out.printf("%3d | %6d | %4d | %6d | %4d%n", t, lazyGold[t] / seeds, lazyInc[t] / seeds, aiGold[t] / (seeds * 6L), aiInc[t] / (seeds * 6L));
            }
            System.out.println("lazy income sources (avg per game): ");
            src.forEach((k, v) -> System.out.println("  " + k + " " + v / seeds));
            System.out.println("ai income sources (avg per kingdom per game): ");
            aiSrc.forEach((k, v) -> System.out.println("  " + k + " " + v / (seeds * 6)));
        }
    }
}
