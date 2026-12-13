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

    // ------------------------------------------------------------------ "end the turn when most are done"

    private static RoomSettings most(int turnSeconds) {
        return new RoomSettings(turnSeconds, 60, SEATS, Controller.AI_BEGINNER, true);
    }

    @Test
    void withoutTheOptionOnlyEveryoneDoneEndsTheTurn() {
        RoomSettings off = new RoomSettings(30, 60, SEATS, Controller.AI_BEGINNER);
        assertFalse(off.endWhenMostDone(), "rooms saved before the option load without it");
        assertEquals(RoomSettings.Early.NONE, off.early(2, 3));
        assertEquals(RoomSettings.Early.NONE, off.early(2, 4));
        assertFalse(RoomSettings.defaults().endWhenMostDone());
    }

    @Test
    void anOddNumberOfChildrenEndsTheTurnWhenMostAreDone() {
        RoomSettings s = most(30);
        assertEquals(RoomSettings.Early.NONE, s.early(1, 3));
        assertEquals(RoomSettings.Early.END, s.early(2, 3));
        assertEquals(RoomSettings.Early.NONE, s.early(2, 5));
        assertEquals(RoomSettings.Early.END, s.early(3, 5));
        assertEquals(RoomSettings.Early.END, s.early(4, 7));
        assertEquals(RoomSettings.Early.END, s.early(1, 1), "one child alone: done is everyone");
        assertEquals(RoomSettings.Early.END, most(0).early(2, 3), "also without a turn clock");
    }

    @Test
    void anEvenNumberOfChildrenCutsTheTurnShortWhenHalfAreDone() {
        RoomSettings s = most(30);
        assertEquals(RoomSettings.Early.NONE, s.early(1, 4));
        assertEquals(RoomSettings.Early.SHORTEN, s.early(2, 4));
        assertEquals(RoomSettings.Early.SHORTEN, s.early(3, 4));
        assertEquals(RoomSettings.Early.SHORTEN, s.early(1, 2));
        assertEquals(RoomSettings.Early.SHORTEN, s.early(3, 6));
        assertEquals(RoomSettings.Early.NONE, most(0).early(2, 4), "without a turn clock there is nothing to cut");
    }

    @Test
    void nobodyDoneOrNobodyPlayingChangesNothing() {
        assertEquals(RoomSettings.Early.NONE, most(30).early(0, 3));
        assertEquals(RoomSettings.Early.NONE, most(30).early(0, 0));
    }

    @Test
    void mostChildrenHaveReadTheSummaryWhenMoreThanHalfHave() {
        assertTrue(RoomSettings.summaryRead(0, 0), "nobody to wait for");
        assertTrue(RoomSettings.summaryRead(1, 1));
        assertFalse(RoomSettings.summaryRead(1, 2));
        assertTrue(RoomSettings.summaryRead(2, 2));
        assertFalse(RoomSettings.summaryRead(1, 3));
        assertTrue(RoomSettings.summaryRead(2, 3));
        assertFalse(RoomSettings.summaryRead(2, 4));
        assertTrue(RoomSettings.summaryRead(3, 4));
        assertTrue(RoomSettings.summaryRead(4, 7));
    }
}
