package pl.kingscastles.engine.turn;

import pl.kingscastles.engine.Balance;
import pl.kingscastles.engine.model.Enums.Mood;
import pl.kingscastles.engine.model.GameState;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.model.Pos;
import pl.kingscastles.engine.model.Settlement;
import pl.kingscastles.engine.model.Territory;

import java.util.Comparator;
import java.util.List;

/** Prestige points and the ways to win: military, the most prestige after the last turn (and the palace in older games). */
public final class Scoring {

    private Scoring() {
    }

    public static int prestige(GameState s, String kingdomId) {
        Balance b = s.balance;
        Kingdom k = s.kingdom(kingdomId);
        Territory territory = Territory.of(s);
        int p = Math.max(0, k.gold) / b.prestigeGoldPer;
        for (Settlement st : s.settlementsOf(kingdomId)) {
            p += st.families * b.prestigePerFamily;
            p += st.buildings.size() * b.prestigePerBuilding;
            p += b.prestigePerSettlement;
        }
        p += countTileImprovements(s, territory, kingdomId) * b.prestigePerBuilding;
        if (k.mood == Mood.HAPPY) {
            p += b.prestigeHappy;
        }
        p += s.alliesOf(kingdomId).size() * b.prestigePerAlly;
        if (k.palaceDone) {
            p += b.prestigePalace;
        }
        p += s.vassalsOf(kingdomId).size() * b.prestigePerVassal;
        p += k.conquests * b.prestigePerConquest;
        if (b.bigKingdomFields > 0 || b.empireFields > 0) {
            p += Empire.prestige(b, Empire.level(b, Empire.fields(s, territory, kingdomId)));
        }
        p += k.brokenPromises * b.prestigeBrokenPromise;
        p -= k.loanLeft / 10;
        return p;
    }

    private static int countTileImprovements(GameState s, Territory territory, String kingdomId) {
        int n = 0;
        for (int y = 0; y < s.map.height; y++) {
            for (int x = 0; x < s.map.width; x++) {
                Pos pos = new Pos(x, y);
                if (s.map.tile(pos).improvement != null && territory.owns(kingdomId, pos)) {
                    n++;
                }
            }
        }
        return n;
    }

    /**
     * Checks for an early win (military, or economic in older games) or the end of the last turn.
     * Sets {@code finished}, {@code winners} and {@code winReason} on the state. There is always exactly one
     * winner: allies do not share the win, and a tie in prestige goes to the kingdom with more gold, then more
     * settlements, then the one that sat down first ({@code winReason} "prestigeTie").
     */
    public static void checkVictory(GameState s) {
        Balance b = s.balance;
        List<Kingdom> rich = s.kingdoms.values().stream()
                .filter(k -> b.palaceWins && k.palaceDone && k.gold >= b.economicWinGold).toList();
        if (!rich.isEmpty()) {
            finish(s, best(s, rich).id, "economic");
            return;
        }
        for (Kingdom k : s.kingdoms.values()) {
            if (k.overlord == null && 1 + s.vassalsOf(k.id).size() >= b.militaryWinKingdoms) {
                finish(s, k.id, "military");
                return;
            }
        }
        if (s.turn > s.maxTurns && !s.kingdoms.isEmpty()) {
            List<Kingdom> all = List.copyOf(s.kingdoms.values());
            Kingdom winner = best(s, all);
            int top = prestige(s, winner.id);
            boolean tie = all.stream().filter(k -> prestige(s, k.id) == top).count() > 1;
            finish(s, winner.id, tie ? "prestigeTie" : "prestige");
        }
    }

    /**
     * The one kingdom that wins among these: the most prestige, then more gold, then more settlements, then the
     * first in seat order (the kingdoms' order in the state), so the result never depends on chance.
     */
    static Kingdom best(GameState s, List<Kingdom> among) {
        Comparator<Kingdom> order = Comparator.comparingInt((Kingdom k) -> prestige(s, k.id))
                .thenComparingInt(k -> k.gold)
                .thenComparingInt(k -> s.settlementsOf(k.id).size());
        Kingdom best = among.get(0);
        for (Kingdom k : among) {
            // strictly better only: on a full tie the earlier seat keeps the win
            if (order.compare(k, best) > 0) {
                best = k;
            }
        }
        return best;
    }

    private static void finish(GameState s, String winner, String reason) {
        s.finished = true;
        s.winReason = reason;
        s.winners.clear();
        s.winners.add(winner);
    }
}
