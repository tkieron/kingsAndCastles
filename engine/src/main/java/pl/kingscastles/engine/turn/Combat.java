package pl.kingscastles.engine.turn;

import pl.kingscastles.engine.Balance;
import pl.kingscastles.engine.model.BuildingType;
import pl.kingscastles.engine.model.GameState;
import pl.kingscastles.engine.model.Settlement;
import pl.kingscastles.engine.model.Terrain;
import pl.kingscastles.engine.model.Unit;
import pl.kingscastles.engine.model.UnitType;

import java.util.Optional;
import java.util.Random;

/**
 * Battle rules, simple enough for a child to re-count on screen:
 * attacker = attack + 2 if strong against the defender (+6 for a Ram against walls)
 * + 1 for every other own fighting unit next to the defender (support, at most +2)
 * + 1 for an Archer standing in a forest or a Spearman on the hills, − 1 for a Knight attacking forest or hills + dice 1–6,
 * defender = defense + 1 for forest/hills (+ 1 more for an Archer in a forest or a Spearman on the hills)
 * + 3 for walls + dice 1–6. Higher wins, a tie goes to the defender.
 */
public final class Combat {

    /**
     * {@code bonus} already holds {@code support} and {@code terrain}; they are kept apart only to show them to the
     * child. For the defender {@code terrain} is the whole terrain bonus (forest or hills, and the favourite field).
     */
    public record Side(int unitId, String owner, UnitType type, int base, int bonus, int support, int terrain, int dice,
                       int total) {
    }

    public record Result(Side attacker, Side defender, boolean attackerWins) {
        public int loserId() {
            return attackerWins ? defender.unitId() : attacker.unitId();
        }

        public int winnerId() {
            return attackerWins ? attacker.unitId() : defender.unitId();
        }
    }

    private Combat() {
    }

    public static Result attack(GameState s, Unit att, Unit def, Random rnd) {
        Optional<Settlement> place = s.settlementAt(def.pos);
        boolean walls = place.isPresent() && place.get().buildings.contains(BuildingType.WALLS)
                && place.get().owner.equals(def.owner);
        int attBonus = att.type.strongAgainst(def.type) ? 2 : 0;
        if (att.type == UnitType.RAM && walls) {
            attBonus += 6;
        }
        int support = support(s, att, def);
        int attTerrain = attackTerrain(s, att, def);
        attBonus += support + attTerrain;
        int defTerrain = defenseTerrain(s, def);
        int defBonus = defTerrain + (walls ? 3 : 0);
        int d1 = dice(rnd);
        int d2 = dice(rnd);
        Side a = new Side(att.id, att.owner, att.type, att.type.attack, attBonus, support, attTerrain, d1,
                att.type.attack + attBonus + d1);
        Side d = new Side(def.id, def.owner, def.type, def.type.defense, defBonus, 0, defTerrain, d2,
                def.type.defense + defBonus + d2);
        return new Result(a, d, a.total() > d.total());
    }

    /** Terrain in attack: +1 on the attacker's favourite field, −1 for a Knight attacking forest or hills. */
    public static int attackTerrain(GameState s, Unit att, Unit def) {
        Terrain mine = s.map.tile(att.pos).terrain;
        Terrain theirs = s.map.tile(def.pos).terrain;
        int out = mine == att.type.favouriteTerrain() ? s.balance.favouriteTerrainBonus : 0;
        if (att.type == UnitType.KNIGHT && (theirs == Terrain.FOREST || theirs == Terrain.HILLS)) {
            out -= s.balance.knightRoughTerrainPenalty;
        }
        return out;
    }

    /** Terrain in defense: forest or hills +1 for everybody, and +1 more on the defender's favourite field. */
    public static int defenseTerrain(GameState s, Unit def) {
        Terrain here = s.map.tile(def.pos).terrain;
        return here.defenseBonus + (here == def.type.favouriteTerrain() ? s.balance.favouriteTerrainBonus : 0);
    }

    /**
     * Support for an attack: the attacker's other fighting units (not settlers) standing next to the defender.
     * Only the attacker's own units count, so the rule stays one sentence long: "friends next to you help".
     */
    public static int support(GameState s, Unit att, Unit def) {
        Balance b = s.balance;
        if (b.supportMax <= 0 || b.supportPerUnit <= 0) {
            return 0;
        }
        long helpers = s.units.stream()
                .filter(u -> u.id != att.id && u.owner.equals(att.owner) && u.type.canFight()
                        && u.pos.isNeighbour(def.pos))
                .count();
        return (int) Math.min(b.supportMax, helpers * b.supportPerUnit);
    }

    /**
     * Two units meeting on the way (same field, or passing each other): both use attack.
     * Returns null on a tie: nobody is beaten and both stop.
     */
    public static Result meeting(Unit first, Unit second, Random rnd) {
        int b1 = first.type.strongAgainst(second.type) ? 2 : 0;
        int b2 = second.type.strongAgainst(first.type) ? 2 : 0;
        int d1 = dice(rnd);
        int d2 = dice(rnd);
        Side a = new Side(first.id, first.owner, first.type, first.type.attack, b1, 0, 0, d1, first.type.attack + b1 + d1);
        Side d = new Side(second.id, second.owner, second.type, second.type.attack, b2, 0, 0, d2, second.type.attack + b2 + d2);
        if (a.total() == d.total()) {
            return null;
        }
        return new Result(a, d, a.total() > d.total());
    }

    static int dice(Random rnd) {
        return 1 + rnd.nextInt(6);
    }
}
