package pl.kingscastles.server.room;

import org.junit.jupiter.api.Test;
import pl.kingscastles.engine.model.Enums.Controller;

import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class RoomSettingsTest {

    private static final List<Controller> SEATS = Collections.nCopies(7, Controller.HUMAN);

    @Test
    void longGamesUpToNinetyTurnsAreAllowed() {
        for (int turns : List.of(30, 45, 60, 75, 90)) {
            assertEquals(turns, new RoomSettings(60, turns, SEATS, Controller.AI_BEGINNER).maxTurns());
        }
    }

    @Test
    void shortGamesSavedEarlierStillLoad() {
        assertEquals(20, new RoomSettings(60, 20, SEATS, Controller.AI_BEGINNER).maxTurns());
    }

    @Test
    void tooShortOrTooLongIsRefused() {
        assertThrows(IllegalArgumentException.class, () -> new RoomSettings(60, 9, SEATS, Controller.AI_BEGINNER));
        assertThrows(IllegalArgumentException.class, () -> new RoomSettings(60, 91, SEATS, Controller.AI_BEGINNER));
    }

    @Test
    void theDefaultGameIsSixtyTurns() {
        assertEquals(60, RoomSettings.defaults().maxTurns());
    }

    @Test
    void theDefaultTurnIsThirtySecondsAndTheWholeGameFitsInAnHour() {
        RoomSettings d = RoomSettings.defaults();
        assertEquals(30, d.turnSeconds());
        assertEquals(45, d.secondsForTurn(1));
        assertEquals(45, d.secondsForTurn(10));
        assertEquals(30, d.secondsForTurn(11));
        assertEquals(30, d.secondsForTurn(60));
        // 10 turns of 45 s and 50 turns of 30 s: 32.5 minutes at most
        assertEquals(10 * 45 + 50 * 30, d.longestGameSeconds());
        assertTrue(d.longestGameSeconds() <= 3600);
    }

    @Test
    void fortyFiveSecondTurnsAlsoFitInAnHour() {
        RoomSettings s = new RoomSettings(45, 60, SEATS, Controller.AI_BEGINNER);
        assertEquals(67, s.secondsForTurn(1));
        assertEquals(10 * 67 + 50 * 45, s.longestGameSeconds());
        assertTrue(s.longestGameSeconds() <= 3600);
    }

    @Test
    void withoutAClockNoTurnHasALimit() {
        RoomSettings s = new RoomSettings(0, 60, SEATS, Controller.AI_BEGINNER);
        assertEquals(0, s.secondsForTurn(1));
        assertEquals(0, s.secondsForTurn(30));
        assertEquals(0, s.longestGameSeconds());
    }

    @Test
    void onlyTheListedTurnLengthsAreAllowed() {
        for (int seconds : RoomSettings.TURN_LENGTHS) {
            assertEquals(seconds, new RoomSettings(seconds, 60, SEATS, Controller.AI_BEGINNER).turnSeconds());
        }
        assertThrows(IllegalArgumentException.class, () -> new RoomSettings(7, 60, SEATS, Controller.AI_BEGINNER));
        assertThrows(IllegalArgumentException.class, () -> new RoomSettings(-30, 60, SEATS, Controller.AI_BEGINNER));
    }
}
