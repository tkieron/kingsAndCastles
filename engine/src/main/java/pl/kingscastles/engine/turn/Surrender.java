package pl.kingscastles.engine.turn;

import pl.kingscastles.engine.model.GameState;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.model.Territory;
import pl.kingscastles.engine.model.Unit;

/**
 * Asking an enemy to give up (rules version 9). A kingdom with a soldier standing on an enemy's land may, as its
 * Diplomacy move, ask that enemy to surrender ({@code ProposeTreaty(to, SURRENDER)}). The enemy answers next turn
 * like any offer. Agreeing makes it a vassal without a fight: no loot, no tribute, only the peace between overlord
 * and vassal; the overlord gets the prestige for a vassal and a step towards the military win. The vassal may buy
 * freedom like any vassal.
 */
public final class Surrender {

    private Surrender() {
    }

    /** Why {@code from} may not ask {@code to} to surrender now, as a translation key, or null when it may. */
    public static String whyNot(GameState s, Territory territory, String from, String to) {
        if (!s.balance.surrender) {
            return "error.surrenderNotInThisGame";
        }
        Kingdom k = s.kingdom(from);
        Kingdom enemy = s.kingdom(to);
        if (k == null || enemy == null || from.equals(to)) {
            return "error.unknownKingdom";
        }
        // only a free kingdom takes a vassal this way, so vassals never go round in a circle
        if (k.overlord != null) {
            return "error.surrenderYouAreVassal";
        }
        if (enemy.overlord != null) {
            return "error.surrenderHasOverlord";
        }
        if (!s.hostile(from, to)) {
            return "error.surrenderAtPeace";
        }
        return soldierOnLand(s, territory, from, to) ? null : "error.surrenderNoArmy";
    }

    /** True when one of the kingdom's soldiers (not a settler) stands on a field of the other kingdom's land. */
    public static boolean soldierOnLand(GameState s, Territory territory, String from, String to) {
        for (Unit u : s.unitsOf(from)) {
            if (u.type.canFight() && to.equals(territory.ownerOf(u.pos))) {
                return true;
            }
        }
        return false;
    }

    /**
     * True when {@code vassal} may still give up to {@code overlord} when it answers: both are still free. Answers are
     * carried out one after another, so this is checked again for each one; two free kingdoms can never close a circle.
     */
    public static boolean canGiveUp(GameState s, String overlord, String vassal) {
        Kingdom v = s.kingdom(vassal);
        Kingdom o = s.kingdom(overlord);
        return s.balance.surrender && v != null && o != null && !overlord.equals(vassal)
                && v.overlord == null && o.overlord == null;
    }
}
