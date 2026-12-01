package pl.kingscastles.engine.sim;

import pl.kingscastles.engine.Balance;
import pl.kingscastles.engine.Game;
import pl.kingscastles.engine.model.Enums.Controller;
import pl.kingscastles.engine.model.GameState;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.turn.ChronicleEvent;
import pl.kingscastles.engine.turn.Empire;
import pl.kingscastles.engine.turn.Scoring;
import pl.kingscastles.engine.turn.TurnReport;
import pl.kingscastles.engine.model.Territory;

import java.util.*;

/**
 * Not a test: does the empire bonus (rules version 10) snowball? Plays 60-turn computer games with and without it and
 * compares how land is spread, how often the biggest land wins, the gap between first and second, and wars.
 * -Dset=bigKingdomFields=55,... tries other numbers.
 */
public class EmpireSim {
    public static void main(String[] a) {
        int seeds = Integer.getInteger("seeds", 40);
        List<Controller> lineup = List.of(Controller.AI_PRO, Controller.AI_ADVANCED, Controller.AI_ADVANCED,
                Controller.AI_PRO, Controller.AI_BEGINNER, Controller.AI_ADVANCED, Controller.AI_ADVANCED);
        for (boolean on : new boolean[]{false, true}) {
            List<Integer> fieldsEnd = new ArrayList<>();
            int foxWins = 0, foxRankSum = 0;
            int big = 0, empire = 0, biggestWins = 0, castles = 0, villages = 0, happyTurns = 0, kingdomTurns = 0;
            long gap = 0, winnerP = 0, empirePrestigeShare = 0;
            Map<String, Integer> reasons = new TreeMap<>();
            for (int seed = 1; seed <= seeds; seed++) {
                Balance b = Balance.forVersion(Balance.VERSION);
                if (!on) { b.bigKingdomFields = 0; b.empireFields = 0; }
                String set = System.getProperty("set");
                if (on && set != null) for (String kv : set.split(",")) {
                    String[] p = kv.split("=");
                    try { Balance.class.getField(p[0]).setInt(b, Integer.parseInt(p[1])); } catch (Exception e) { throw new RuntimeException(e); }
                }
                List<Game.Seat> seats = new ArrayList<>();
                for (Controller c : lineup) seats.add(new Game.Seat("ai", c));
                Game g = Game.create(new Game.Setup(seed, 60, seats, Controller.AI_ADVANCED, b));
                if (Boolean.getBoolean("expander")) {
                    // like a child who sends settlers: the first kingdom gets two more villages at the start
                    GameState st = g.state();
                    var home = st.castleOf("fox").orElseThrow().pos;
                    int added = 0;
                    for (int d = 3; d <= 5 && added < 2; d++) for (int dy = -d; dy <= d && added < 2; dy++) for (int dx = -d; dx <= d && added < 2; dx++) {
                        var p = new pl.kingscastles.engine.model.Pos(home.x() + dx, home.y() + dy);
                        if (!st.map.inBounds(p) || !st.map.passable(p) || st.map.tile(p).terrain == pl.kingscastles.engine.model.Terrain.RIVER) continue;
                        if (st.settlements.stream().anyMatch(x -> x.pos.distance(p) < 3)) continue;
                        st.settlements.add(new pl.kingscastles.engine.model.Settlement(st.newId(), "New " + added, p, false, "fox", 2));
                        added++;
                    }
                }
                while (!g.state().finished) {
                    TurnReport r = g.endTurn();
                    for (ChronicleEvent e : r.events()) {
                        if (e.key().equals("chronicle.castleCaptured")) castles++;
                        if (e.key().equals("chronicle.villageCaptured")) villages++;
                    }
                    for (Kingdom k : g.state().kingdoms.values()) {
                        kingdomTurns++;
                        if (k.mood == pl.kingscastles.engine.model.Enums.Mood.HAPPY) happyTurns++;
                    }
                }
                GameState s = g.state();
                reasons.merge(s.winReason, 1, Integer::sum);
                Territory t = Territory.of(s);
                String biggest = null; int most = -1;
                List<Integer> ps = new ArrayList<>();
                for (Kingdom k : s.kingdoms.values()) {
                    int f = Empire.fields(s, t, k.id);
                    fieldsEnd.add(f);
                    int lvl = Empire.level(b, f);
                    if (lvl == 1) big++;
                    if (lvl == 2) empire++;
                    if (f > most) { most = f; biggest = k.id; }
                    ps.add(Scoring.prestige(s, k.id));
                }
                ps.sort(Comparator.reverseOrder());
                gap += ps.get(0) - ps.get(1);
                winnerP += ps.get(0);
                String w = s.winners.get(0);
                if (w.equals("fox")) foxWins++;
                int foxP = Scoring.prestige(s, "fox");
                foxRankSum += 1 + (int) s.kingdoms.keySet().stream().filter(x -> Scoring.prestige(s, x) > foxP).count();
                if (w.equals(biggest)) biggestWins++;
                empirePrestigeShare += 100L * Empire.prestige(b, Empire.level(b, Empire.fields(s, t, w))) / Math.max(1, ps.get(0));
            }
            Collections.sort(fieldsEnd);
            System.out.printf("%s: %s | pola na koncu mediana %d, max %d | duze krolestwa %.2f/gre, imperia %.2f/gre | najwiekszy teren wygrywa %d/%d | "
                            + "prestiz zwyciezcy %d, przewaga nad 2. %d (imperium to %d%% jego prestizu) | zamki %.2f, wioski %.2f na gre | zadowoleni %.0f%% tur%n",
                    on ? "Z IMPERIUM " : "BEZ IMPERIUM", reasons, fieldsEnd.get(fieldsEnd.size() / 2), fieldsEnd.get(fieldsEnd.size() - 1),
                    big / (double) seeds, empire / (double) seeds, biggestWins, seeds, winnerP / seeds, gap / seeds, empirePrestigeShare / seeds,
                    castles / (double) seeds, villages / (double) seeds, 100.0 * happyTurns / kingdomTurns);
            System.out.printf("    Lis (pierwszy, Pro): wygrywa %d/%d, srednie miejsce %.2f%n", foxWins, seeds, foxRankSum / (double) seeds);
        }
    }
}
