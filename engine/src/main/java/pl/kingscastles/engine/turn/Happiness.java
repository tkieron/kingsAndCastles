package pl.kingscastles.engine.turn;

import pl.kingscastles.engine.Balance;
import pl.kingscastles.engine.model.BuildingType;
import pl.kingscastles.engine.model.Enums.Mood;
import pl.kingscastles.engine.model.GameState;
import pl.kingscastles.engine.model.HappinessLine;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.model.Settlement;
import pl.kingscastles.engine.model.Unit;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiPredicate;

/**
 * How happy a kingdom's people are, counted in points at the end of every turn (phase 8):
 * <ul>
 *   <li>tax: low +1, medium 0, high -2</li>
 *   <li>+1 for every building for the people (market, inn, walls in each settlement, the finished Great Palace)</li>
 *   <li>-1 for every soldier above one per two families (settlers do not count)</li>
 *   <li>-2 in a turn the food ran out</li>
 *   <li>+1 for a big kingdom, +2 for an empire (land, see {@link Empire}; rules version 10)</li>
 * </ul>
 * 3 points or more: happy (prestige bonus). 0 to 2: fine. Below 0: sad, which means less tax, no growth and
 * no new soldiers until the people cheer up. All numbers are in {@link Balance}.
 * Games started before happiness points ({@code happinessPoints == false}) keep the older mood: tax, any inn, hunger.
 */
public final class Happiness {

    private Happiness() {
    }

    /** Counts the points again and sets the kingdom's happiness, its reasons and its mood. */
    public static void update(GameState s, Kingdom k, boolean hungry, BiPredicate<Settlement, BuildingType> works) {
        Balance b = s.balance;
        List<HappinessLine> lines = new ArrayList<>();
        lines.add(line("happy.tax", taxPoints(b, k), "rate", k.tax));
        List<Settlement> own = s.settlementsOf(k.id);
        if (b.happinessPoints) {
            Map<BuildingType, Integer> count = new EnumMap<>(BuildingType.class);
            for (Settlement st : own) {
                for (BuildingType t : st.buildings) {
                    if (t.forPeople() && works.test(st, t)) {
                        count.merge(t, 1, Integer::sum);
                    }
                }
            }
            if (k.palaceDone) {
                count.merge(BuildingType.GREAT_PALACE, 1, Integer::sum);
            }
            count.forEach((t, n) -> lines.add(line("happy.building", n * b.happyPerPublicBuilding, "building", t, "n", n)));
            int empire = Empire.happiness(b, k.empireLevel);
            if (empire != 0) {
                lines.add(line(k.empireLevel == 2 ? "happy.empire" : "happy.bigKingdom", empire, "fields", k.fields));
            }
            int soldiers = soldiers(s, k.id);
            int calm = calmSoldiers(s, k.id);
            lines.add(line("happy.army", -Math.max(0, soldiers - calm), "units", soldiers, "calm", calm));
        } else if (own.stream().anyMatch(st -> works.test(st, BuildingType.INN))) {
            lines.add(line("happy.building", 1, "building", BuildingType.INN, "n", 1));
        }
        if (hungry) {
            lines.add(line("happy.hunger", b.happyHunger));
        }
        int points = lines.stream().mapToInt(HappinessLine::points).sum();
        k.happiness = points;
        k.happinessLines = List.copyOf(lines);
        k.mood = points >= b.happyFrom ? Mood.HAPPY : points >= 0 ? Mood.NORMAL : Mood.SAD;
    }

    /** Soldiers: every unit that can fight (settlers are not soldiers). */
    public static int soldiers(GameState s, String kingdomId) {
        int n = 0;
        for (Unit u : s.unitsOf(kingdomId)) {
            if (u.type.canFight()) {
                n++;
            }
        }
        return n;
    }

    /** How many soldiers the people accept without grumbling: one per {@code familiesPerSoldier} families. */
    public static int calmSoldiers(GameState s, String kingdomId) {
        if (s.balance.familiesPerSoldier <= 0) {
            return Integer.MAX_VALUE;
        }
        int families = s.settlementsOf(kingdomId).stream().mapToInt(st -> st.families).sum();
        return families / s.balance.familiesPerSoldier;
    }

    /** Sad people send nobody to the army: no new soldiers (settlers may still go). */
    public static boolean noNewSoldiers(GameState s, Kingdom k) {
        return s.balance.happinessPoints && k.mood == Mood.SAD;
    }

    static int taxPoints(Balance b, Kingdom k) {
        return switch (k.tax) {
            case LOW -> b.happyTaxLow;
            case MEDIUM -> b.happyTaxMedium;
            case HIGH -> b.happyTaxHigh;
        };
    }

    private static HappinessLine line(String key, int points, Object... kv) {
        Map<String, Object> params = new LinkedHashMap<>();
        for (int i = 0; i + 1 < kv.length; i += 2) {
            params.put(String.valueOf(kv[i]), kv[i + 1]);
        }
        return new HappinessLine(key, points, params);
    }
}
