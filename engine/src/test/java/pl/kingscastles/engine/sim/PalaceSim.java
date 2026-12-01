package pl.kingscastles.engine.sim;

import pl.kingscastles.engine.Balance;
import pl.kingscastles.engine.Game;
import pl.kingscastles.engine.model.Enums.Controller;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.turn.ChronicleEvent;
import pl.kingscastles.engine.turn.Scoring;
import pl.kingscastles.engine.turn.TurnReport;

import java.util.*;

/** Not a test: compares ways to treat the Great Palace over many 60-turn computer games. */
public class PalaceSim {
    record Variant(String name, Map<String, Integer> set) {}

    public static void main(String[] a) {
        int seeds = Integer.getInteger("seeds", 30), turns = 60;
        List<Variant> all = List.of(
                new Variant("A teraz (final Wielkiego Krola)", Map.of()),
                new Variant("B1 trudniej: 4000 zl", Map.of("economicWinGold", 4000)),
                new Variant("B2 trudniej: 25 rat + 3000 zl", Map.of("economicWinGold", 3000, "palaceInstallments", 25)),
                new Variant("C bez wygranej palacem", Map.of("economicWinGold", Integer.MAX_VALUE)),
                new Variant("D palac = +150 prestizu", Map.of("economicWinGold", Integer.MAX_VALUE, "prestigePalace", 150)),
                new Variant("F palac +100, zloto 1 pkt za 20", Map.of("economicWinGold", Integer.MAX_VALUE, "prestigePalace", 100, "prestigeGoldPer", 20)),
                new Variant("E palac +200, zloto 1 pkt za 30", Map.of("economicWinGold", Integer.MAX_VALUE, "prestigePalace", 200, "prestigeGoldPer", 30)));
        List<Controller> lineup = List.of(Controller.AI_PRO, Controller.AI_ADVANCED, Controller.AI_ADVANCED,
                Controller.AI_PRO, Controller.AI_BEGINNER, Controller.AI_ADVANCED, Controller.AI_ADVANCED);
        List<Variant> variants = System.getProperty("only") == null ? all : all.stream().filter(x -> x.name.startsWith(System.getProperty("only"))).toList();
        for (Variant v : variants) {
            Map<String, Integer> reasons = new TreeMap<>();
            int endSum = 0, battles = 0, castles = 0, villages = 0, vassalsEnd = 0, winnerPalace = 0, prestigeGames = 0;
            int palaces = 0, palaceTurnSum = 0;
            long goldShare = 0, winnerPrestige = 0, palaceShare = 0;
            List<Integer> ends = new ArrayList<>();
            for (int seed = 1; seed <= seeds; seed++) {
                Balance b = Balance.forVersion(Balance.VERSION);
                v.set.forEach((k, val) -> {
                    try { Balance.class.getField(k).setInt(b, val); } catch (Exception e) { throw new RuntimeException(e); }
                });
                List<Game.Seat> seats = new ArrayList<>();
                for (Controller c : lineup) seats.add(new Game.Seat("ai", c));
                Game g = Game.create(new Game.Setup(seed, turns, seats, Controller.AI_ADVANCED, b));
                Map<String, Integer> palaceAt = new HashMap<>();
                int t = 0;
                while (!g.state().finished) {
                    t = g.state().turn;
                    TurnReport r = g.endTurn();
                    for (ChronicleEvent e : r.events()) {
                        switch (e.key()) {
                            case "chronicle.battle", "chronicle.meeting" -> battles++;
                            case "chronicle.castleCaptured" -> castles++;
                            case "chronicle.villageCaptured" -> villages++;
                            default -> { }
                        }
                    }
                    for (Kingdom k : g.state().kingdoms.values())
                        if (k.palaceDone) palaceAt.putIfAbsent(k.id, t);
                }
                var s = g.state();
                endSum += t; ends.add(t);
                reasons.merge(s.winReason, 1, Integer::sum);
                for (Kingdom k : s.kingdoms.values()) vassalsEnd += k.overlord != null ? 1 : 0;
                palaces += palaceAt.size();
                for (int x : palaceAt.values()) palaceTurnSum += x;
                if ("prestige".equals(s.winReason)) {
                    prestigeGames++;
                    Kingdom w = s.kingdom(s.winners.get(0));
                    int p = Scoring.prestige(s, w.id);
                    winnerPrestige += p;
                    goldShare += 100L * (Math.max(0, w.gold) / b.prestigeGoldPer) / Math.max(1, p);
                    if (w.palaceDone) { winnerPalace++; palaceShare += 100L * b.prestigePalace / Math.max(1, p); }
                }
            }
            Collections.sort(ends);
            System.out.printf("=== %s: koniec sr. %.1f (min %d, max %d) | %s | bitwy/gre %.1f, zamki zdobyte %.1f, wioski %.1f, wasale na koncu %.1f | palace gotowe/gre %.1f (sr. tura %d)%n",
                    v.name, endSum / (double) seeds, ends.get(0), ends.get(ends.size() - 1), reasons,
                    battles / (double) seeds, castles / (double) seeds, villages / (double) seeds, vassalsEnd / (double) seeds,
                    palaces / (double) seeds, palaces == 0 ? 0 : palaceTurnSum / palaces);
            if (prestigeGames > 0) {
                System.out.printf("    wygrany prestizem: sr. prestiz %d, z tego zloto %d%%, mial palac w %d/%d gier, palac to %d%% jego prestizu%n",
                        winnerPrestige / prestigeGames, goldShare / prestigeGames, winnerPalace, prestigeGames,
                        winnerPalace == 0 ? 0 : palaceShare / winnerPalace);
            }
        }
    }
}
