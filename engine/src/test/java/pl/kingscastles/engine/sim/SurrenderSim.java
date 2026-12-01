package pl.kingscastles.engine.sim;

import pl.kingscastles.engine.Balance;
import pl.kingscastles.engine.Game;
import pl.kingscastles.engine.model.Enums.Controller;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.turn.ChronicleEvent;
import pl.kingscastles.engine.turn.TurnReport;

import java.util.*;

/** Not a test: how often computer kings ask for and agree to surrender, and whether it ends games early. */
public class SurrenderSim {
    public static void main(String[] a) {
        int seeds = Integer.getInteger("seeds", 40), turns = 60;
        List<Controller> lineup = List.of(Controller.AI_PRO, Controller.AI_ADVANCED, Controller.AI_ADVANCED,
                Controller.AI_PRO, Controller.AI_BEGINNER, Controller.AI_ADVANCED, Controller.AI_ADVANCED);
        for (boolean surrender : new boolean[]{false, true}) {
            Map<String, Integer> reasons = new TreeMap<>();
            int endSum = 0, asked = 0, gaveUp = 0, castles = 0, vassalsEnd = 0;
            for (int seed = 1; seed <= seeds; seed++) {
                Balance b = Balance.forVersion(Balance.VERSION);
                b.surrender = surrender;
                List<Game.Seat> seats = new ArrayList<>();
                for (Controller c : lineup) seats.add(new Game.Seat("ai", c));
                Game g = Game.create(new Game.Setup(seed, turns, seats, Controller.AI_ADVANCED, b));
                int t = 0;
                while (!g.state().finished) {
                    t = g.state().turn;
                    TurnReport r = g.endTurn();
                    for (ChronicleEvent e : r.events()) {
                        switch (e.key()) {
                            case "chronicle.surrenderDemanded" -> asked++;
                            case "chronicle.surrendered" -> gaveUp++;
                            case "chronicle.castleCaptured" -> castles++;
                            default -> { }
                        }
                    }
                }
                endSum += t;
                reasons.merge(g.state().winReason, 1, Integer::sum);
                for (Kingdom k : g.state().kingdoms.values()) vassalsEnd += k.overlord != null ? 1 : 0;
            }
            System.out.printf("surrender=%s: koniec sr. %.1f | %s | prosby/gre %.1f, poddania/gre %.2f, zamki zdobyte/gre %.2f, wasale na koncu %.2f%n",
                    surrender, endSum / (double) seeds, reasons, asked / (double) seeds, gaveUp / (double) seeds,
                    castles / (double) seeds, vassalsEnd / (double) seeds);
        }
    }
}
