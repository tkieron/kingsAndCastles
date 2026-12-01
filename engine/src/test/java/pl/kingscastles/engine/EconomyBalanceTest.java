package pl.kingscastles.engine;

import org.junit.jupiter.api.Test;
import pl.kingscastles.engine.model.Enums.Controller;
import pl.kingscastles.engine.turn.TurnReport;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Whole games with computer kings: a king who only collects a low tax must earn far less than kings who build
 * markets and mines (play test, December 2026: "gold flows even at a low tax").
 */
class EconomyBalanceTest {

    @Test
    void doingNothingAtALowTaxEarnsFarLessThanBuilding() {
        long idle = 0;
        long builders = 0;
        for (long seed = 1; seed <= 3; seed++) {
            // fox is a child who presses Ready every turn and gives no orders (low tax, nothing built)
            Game g = Game.create(new Game.Setup(seed, 60, List.of(new Game.Seat("Idle", Controller.HUMAN)),
                    Controller.AI_ADVANCED, new Balance()));
            for (int t = 1; t <= 25 && !g.state().finished; t++) {
                g.markPresent("fox");
                TurnReport r = g.endTurn();
                if (t <= 10) {
                    continue;
                }
                for (var e : r.ledgers().entrySet()) {
                    long earned = e.getValue().stream().mapToLong(l -> Math.max(0, l.gold())).sum();
                    if (e.getKey().equals("fox")) {
                        idle += earned * 6;
                    } else {
                        builders += earned;
                    }
                }
            }
        }
        // per kingdom: the idle child earns less than a third of what a building computer king earns
        assertTrue(idle * 3 < builders, "idle " + idle / 6 + " vs builders " + builders / 6);
    }
}
