package pl.kingscastles.engine.sim;

import pl.kingscastles.engine.Balance;
import pl.kingscastles.engine.Game;
import pl.kingscastles.engine.model.Enums.Controller;
import pl.kingscastles.engine.model.GameState;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.model.Pos;
import pl.kingscastles.engine.model.Settlement;
import pl.kingscastles.engine.model.Territory;
import pl.kingscastles.engine.model.Unit;
import pl.kingscastles.engine.model.UnitType;
import pl.kingscastles.engine.turn.ChronicleEvent;
import pl.kingscastles.engine.turn.TurnReport;

import java.util.*;

/**
 * Not a test: would faster armies make wars happen? Compares unit movement as designed (100%) with 150% and 200%
 * ({@code Balance.movePercent}) and with free walking ({@code Balance.freeMarch}: walking needs no Army move).
 * Part 1 measures on the maps how many turns of walking it takes from a castle to stand next to another castle.
 * Part 2 plays computer games and counts conquests, when they happen, how games end, early knock-outs, how long a
 * defender has between the first enemy on its land and losing the castle, and how knights do.
 * -Dseeds=40 -Dturns=60 -Donly=0,2 (variants by number) -Dset=castleProtectedUntilTurn=12,... (Balance numbers for every variant)
 */
public class MovementSim {
    record Variant(String name, int percent, boolean free, int prey) { }

    public static void main(String[] a) {
        int seeds = Integer.getInteger("seeds", 40), turns = Integer.getInteger("turns", 60);
        List<Variant> variants = List.of(
                new Variant("x1 (dzis), zasieg krola 10", 100, false, 10),
                new Variant("x1,5, zasieg krola 15", 150, false, 15),
                new Variant("x2, zasieg krola 20", 200, false, 20),
                new Variant("x2, zasieg krola 10 (sam ruch)", 200, false, 10),
                new Variant("x1, zasieg krola 20 (sama odwaga)", 100, false, 20),
                new Variant("wolny marsz x1, zasieg 10", 100, true, 10),
                new Variant("wolny marsz x1, zasieg 20", 100, true, 20));
        List<Controller> lineup = List.of(Controller.AI_PRO, Controller.AI_ADVANCED, Controller.AI_ADVANCED,
                Controller.AI_PRO, Controller.AI_BEGINNER, Controller.AI_ADVANCED, Controller.AI_ADVANCED);

        System.out.println("== Czesc 1: tury samego marszu od zamku do pola obok innego zamku (najlepsza droga) ==");
        for (int pct : new int[]{100, 150, 200}) {
            for (UnitType t : new UnitType[]{UnitType.SPEARMAN, UnitType.KNIGHT}) {
                List<Integer> first = new ArrayList<>(), second = new ArrayList<>(), third = new ArrayList<>(), all = new ArrayList<>();
                for (int seed = 1; seed <= seeds; seed++) {
                    Balance b = Balance.forVersion(Balance.VERSION);
                    b.movePercent = pct;
                    Game g = Game.create(new Game.Setup(seed, turns, seats(lineup), Controller.AI_ADVANCED, b));
                    GameState s = g.state();
                    List<Pos> castles = s.settlements.stream().filter(st -> st.castle).map(st -> st.pos).toList();
                    for (Pos from : castles) {
                        List<Integer> ds = new ArrayList<>();
                        for (Pos to : castles) if (!to.equals(from)) ds.add(turnsTo(s, b.move(t), from, to));
                        Collections.sort(ds);
                        first.add(ds.get(0));
                        second.add(ds.get(1));
                        third.add(ds.get(2));
                        all.addAll(ds);
                    }
                }
                System.out.printf("ruch %3d%% %-8s (pkt %d): najblizszy sasiad sr. %.1f tury, drugi %.1f, trzeci %.1f, mediana do wszystkich %d, najdalszy sr. %.1f%n",
                        pct, t, Balance.forVersion(Balance.VERSION).move(t) * pct / 100, avg(first), avg(second), avg(third), median(all),
                        all.stream().mapToInt(Integer::intValue).max().orElse(0) * 1.0);
            }
        }

        System.out.println();
        System.out.println("== Czesc 2: " + seeds + " gier po " + turns + " tur, 7 komputerowych kroli (2 pro, 4 sredni, 1 poczatkujacy) ==");
        String only = System.getProperty("only");
        for (int vi = 0; vi < variants.size(); vi++) {
            Variant v = variants.get(vi);
            if (only != null && !Arrays.asList(only.split(",")).contains(String.valueOf(vi))) continue;
            Map<String, Integer> reasons = new TreeMap<>();
            int castles = 0, villages = 0, surrenders = 0, battles = 0, endSum = 0;
            int knightAttacks = 0, knightWins = 0, otherAttacks = 0, otherWins = 0;
            int vassalBy20 = 0, vassalBy30 = 0, vassalEnd = 0, beginnerLostCastle = 0;
            int gamesWithCastleBy20 = 0;
            List<Integer> firstCastle = new ArrayList<>(), reaction = new ArrayList<>(), bestConqueror = new ArrayList<>();
            List<Integer> conqueredKingdoms = new ArrayList<>();
            int militaryWins = 0;
            List<Integer> militaryWinTurn = new ArrayList<>();
            for (int seed = 1; seed <= seeds; seed++) {
                Balance b = Balance.forVersion(Balance.VERSION);
                b.movePercent = v.percent;
                b.freeMarch = v.free;
                pl.kingscastles.engine.ai.ComputerKing.preyDistanceForSim = v.prey;
                String set = System.getProperty("set");
                if (set != null) for (String kv : set.split(",")) {
                    String[] p = kv.split("=");
                    try { Balance.class.getField(p[0]).setInt(b, Integer.parseInt(p[1])); } catch (Exception e) { throw new RuntimeException(e); }
                }
                Game g = Game.create(new Game.Setup(seed, turns, seats(lineup), Controller.AI_ADVANCED, b));
                GameState s = g.state();
                Map<String, Integer> lastClear = new HashMap<>();
                for (String k : s.kingdoms.keySet()) lastClear.put(k, 1);
                Map<String, Set<String>> beaten = new HashMap<>();
                int first = -1, t = 0;
                String beginner = new ArrayList<>(s.kingdoms.keySet()).get(4);
                while (!s.finished) {
                    t = s.turn;
                    TurnReport r = g.endTurn();
                    for (ChronicleEvent e : r.events()) {
                        switch (e.key()) {
                            case "chronicle.castleCaptured" -> {
                                castles++;
                                String victim = (String) e.params().get("vassal");
                                if (first < 0) first = t;
                                reaction.add(t - lastClear.get(victim));
                                beaten.computeIfAbsent((String) e.params().get("by"), x -> new HashSet<>()).add(victim);
                                if (victim.equals(beginner)) beginnerLostCastle++;
                            }
                            case "chronicle.villageCaptured" -> villages++;
                            case "chronicle.surrendered" -> {
                                surrenders++;
                                beaten.computeIfAbsent((String) e.params().get("by"), x -> new HashSet<>()).add((String) e.params().get("vassal"));
                            }
                            case "chronicle.battle" -> {
                                battles++;
                                boolean won = Boolean.TRUE.equals(e.params().get("attackerWins"));
                                if (e.params().get("attackerUnit") == UnitType.KNIGHT) { knightAttacks++; if (won) knightWins++; }
                                else { otherAttacks++; if (won) otherWins++; }
                            }
                            default -> { }
                        }
                    }
                    // a kingdom whose land holds no enemy soldier this turn is "clear"
                    Territory terr = Territory.of(s);
                    for (String k : s.kingdoms.keySet()) {
                        boolean threatened = false;
                        for (Unit u : s.units) {
                            if (u.type.canFight() && !u.owner.equals(k) && s.hostile(k, u.owner) && terr.owns(k, u.pos)) threatened = true;
                        }
                        if (!threatened) lastClear.put(k, s.turn - 1);
                    }
                    if (!s.finished && s.turn == 21) {
                        for (Kingdom k : s.kingdoms.values()) if (k.overlord != null) vassalBy20++;
                        if (first > 0 && first <= 20) gamesWithCastleBy20++;
                    }
                    if (!s.finished && s.turn == 31) for (Kingdom k : s.kingdoms.values()) if (k.overlord != null) vassalBy30++;
                }
                endSum += t;
                reasons.merge(s.winReason, 1, Integer::sum);
                if (s.winReason != null && s.winReason.startsWith("military")) { militaryWins++; militaryWinTurn.add(t); }
                if (first > 0) firstCastle.add(first);
                for (Kingdom k : s.kingdoms.values()) if (k.overlord != null) vassalEnd++;
                int best = 0;
                for (Kingdom k : s.kingdoms.values()) best = Math.max(best, k.conquests);
                bestConqueror.add(best);
                conqueredKingdoms.add(beaten.values().stream().mapToInt(Set::size).max().orElse(0));
            }
            double n = seeds;
            System.out.printf("%s | koniec sr. tura %.1f | %s%n", v.name, endSum / n, reasons);
            System.out.printf("    zamki zdobyte %.2f/gre, poddania %.2f/gre, wioski zdobyte %.2f/gre, bitwy %.1f/gre%n",
                    castles / n, surrenders / n, villages / n, battles / n);
            System.out.printf("    pierwszy zdobyty zamek: w %d/%d gier, mediana tura %s; gry z zamkiem zdobytym do tury 20: %d%n",
                    firstCastle.size(), seeds, firstCastle.isEmpty() ? "-" : median(firstCastle), gamesWithCastleBy20);
            System.out.printf("    najlepszy zdobywca: sr. %.2f podbojow (zamki+wioski), sr. %.2f pokonanych krolestw (zamek lub poddanie), max %d%n",
                    avg(bestConqueror), avg(conqueredKingdoms), conqueredKingdoms.stream().mapToInt(Integer::intValue).max().orElse(0));
            System.out.printf("    wygrane wojskowe (4 krolestwa) %d/%d%s%n", militaryWins, seeds,
                    militaryWinTurn.isEmpty() ? "" : ", mediana tura " + median(militaryWinTurn));
            System.out.printf("    wasale po turze 20: %.2f/gre, po 30: %.2f/gre, na koncu: %.2f/gre; poczatkujacy krol stracil zamek w %d/%d gier%n",
                    vassalBy20 / n, vassalBy30 / n, vassalEnd / n, beginnerLostCastle, seeds);
            System.out.printf("    czas obroncy (tury od pierwszego wroga na ziemi do utraty zamku): mediana %s, %s%n",
                    reaction.isEmpty() ? "-" : median(reaction), reaction.isEmpty() ? "" : "<=2 tury w " + reaction.stream().filter(x -> x <= 2).count() + "/" + reaction.size());
            System.out.printf("    ataki rycerzy: %d/gre, wygrane %.0f%% | ataki innych: %d/gre, wygrane %.0f%%%n",
                    Math.round(knightAttacks / n), 100.0 * knightWins / Math.max(1, knightAttacks),
                    Math.round(otherAttacks / n), 100.0 * otherWins / Math.max(1, otherAttacks));
        }
    }

    private static List<Game.Seat> seats(List<Controller> lineup) {
        List<Game.Seat> seats = new ArrayList<>();
        for (Controller c : lineup) seats.add(new Game.Seat("ai", c));
        return seats;
    }

    /**
     * Fewest turns for a unit with {@code points} movement to stand next to {@code goal}, by the game's rule (one step is
     * always allowed, further steps must fit into the points left). Settlements and other units are ignored.
     */
    static int turnsTo(GameState s, int points, Pos from, Pos goal) {
        // state: (turns used, points left in the current turn) ordered by turns, then most points left
        int w = s.map.width, h = s.map.height;
        int[][] bestT = new int[h][w], bestP = new int[h][w];
        for (int[] row : bestT) Arrays.fill(row, Integer.MAX_VALUE);
        PriorityQueue<int[]> q = new PriorityQueue<>(Comparator.<int[]>comparingInt(x -> x[2]).thenComparingInt(x -> -x[3]));
        q.add(new int[]{from.x(), from.y(), 0, 0});
        bestT[from.y()][from.x()] = 0;
        while (!q.isEmpty()) {
            int[] c = q.poll();
            Pos p = new Pos(c[0], c[1]);
            if (p.isNeighbour(goal)) return c[2];
            if (c[2] > bestT[c[1]][c[0]] || (c[2] == bestT[c[1]][c[0]] && c[3] < bestP[c[1]][c[0]])) continue;
            for (Pos n : p.neighbours()) {
                if (!s.map.inBounds(n) || !s.map.passable(n)) continue;
                int cost = s.map.tile(n).moveCost();
                int nt, np;
                if (c[3] >= cost) { nt = c[2]; np = c[3] - cost; }      // fits into this turn
                else { nt = c[2] + 1; np = Math.max(0, points - cost); } // a new turn: first step always allowed
                if (nt < bestT[n.y()][n.x()] || (nt == bestT[n.y()][n.x()] && np > bestP[n.y()][n.x()])) {
                    bestT[n.y()][n.x()] = nt;
                    bestP[n.y()][n.x()] = np;
                    q.add(new int[]{n.x(), n.y(), nt, np});
                }
            }
        }
        return 99;
    }

    private static double avg(List<Integer> xs) {
        return xs.stream().mapToInt(Integer::intValue).average().orElse(0);
    }

    private static int median(List<Integer> xs) {
        List<Integer> c = new ArrayList<>(xs);
        Collections.sort(c);
        return c.get(c.size() / 2);
    }
}
