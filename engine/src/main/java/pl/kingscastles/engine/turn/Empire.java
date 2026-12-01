package pl.kingscastles.engine.turn;

import pl.kingscastles.engine.Balance;
import pl.kingscastles.engine.model.GameState;
import pl.kingscastles.engine.model.Pos;
import pl.kingscastles.engine.model.Territory;

/**
 * Living in an empire makes people proud (rules version 10). The land of a kingdom is every field of its territory
 * (within 2 of its castle and villages). A castle and a village at the start hold about 42 fields; a third settlement
 * makes a big kingdom ({@link Balance#bigKingdomFields}), a fourth an empire ({@link Balance#empireFields}). Each level
 * adds happiness points every turn and prestige while it lasts. Both are small and fixed, so a big kingdom does not
 * run away from the others (checked with {@code sim/EmpireSim}).
 */
public final class Empire {

    private Empire() {
    }

    /** Fields of land the kingdom owns. */
    public static int fields(GameState s, Territory territory, String kingdomId) {
        int n = 0;
        for (int y = 0; y < s.map.height; y++) {
            for (int x = 0; x < s.map.width; x++) {
                if (territory.owns(kingdomId, new Pos(x, y))) {
                    n++;
                }
            }
        }
        return n;
    }

    /** 0 = an ordinary kingdom, 1 = a big kingdom, 2 = an empire. Always 0 in games before the rule. */
    public static int level(Balance b, int fields) {
        if (b.empireFields > 0 && fields >= b.empireFields) {
            return 2;
        }
        return b.bigKingdomFields > 0 && fields >= b.bigKingdomFields ? 1 : 0;
    }

    public static int happiness(Balance b, int level) {
        return switch (level) {
            case 2 -> b.happyEmpire;
            case 1 -> b.happyBigKingdom;
            default -> 0;
        };
    }

    public static int prestige(Balance b, int level) {
        return switch (level) {
            case 2 -> b.prestigeEmpire;
            case 1 -> b.prestigeBigKingdom;
            default -> 0;
        };
    }
}
