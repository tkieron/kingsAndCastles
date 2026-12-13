package pl.kingscastles.server.room;

import pl.kingscastles.engine.model.Enums.Controller;

import java.util.List;

/**
 * What the host chooses in the lobby.
 *
 * @param turnSeconds 30, 45, 60, 90, 120, 180, or 0 for "no limit" (the turn ends when everyone is ready).
 *                    The first {@link #WARMUP_TURNS} turns get half as much time again ({@link #secondsForTurn}).
 * @param maxTurns    10 to 90 (the lobby offers 30 to 90; shorter games saved earlier still load)
 * @param seats       seven entries in kingdom order: HUMAN = a seat for a child, or a computer level.
 *                    A child seat nobody took is played by the computer at {@code emptySeatLevel}.
 * @param emptySeatLevel computer level for child seats left empty when the game starts
 * @param endWhenMostDone "end the turn when most children are done" ({@link #early}); the turn length stays as chosen.
 *                    Rooms saved before this option existed load with false.
 */
public record RoomSettings(int turnSeconds, int maxTurns, List<Controller> seats, Controller emptySeatLevel,
                           boolean endWhenMostDone) {

    public static final List<Integer> TURN_LENGTHS = List.of(0, 30, 45, 60, 90, 120, 180);
    /** The first turns of a game get more time: the children are still learning what to do. */
    public static final int WARMUP_TURNS = 10;
    public static final int MIN_TURNS = 10;
    public static final int MAX_TURNS = 90;

    public RoomSettings {
        if (!TURN_LENGTHS.contains(turnSeconds)) {
            throw new IllegalArgumentException("Turn length must be one of " + TURN_LENGTHS);
        }
        if (maxTurns < MIN_TURNS || maxTurns > MAX_TURNS) {
            throw new IllegalArgumentException("A game has " + MIN_TURNS + " to " + MAX_TURNS + " turns");
        }
        if (seats == null || seats.size() != 7) {
            throw new IllegalArgumentException("Seven seats, one per kingdom");
        }
        if (emptySeatLevel == null || emptySeatLevel == Controller.HUMAN) {
            emptySeatLevel = Controller.AI_BEGINNER;
        }
        seats = List.copyOf(seats);
    }

    /** Without the "end when most are done" option, as before it existed. */
    public RoomSettings(int turnSeconds, int maxTurns, List<Controller> seats, Controller emptySeatLevel) {
        this(turnSeconds, maxTurns, seats, emptySeatLevel, false);
    }

    /** What "end the turn when most children are done" does with the turn right now. */
    public enum Early { NONE, SHORTEN, END }

    /** A shortened turn loses this share of its full length (a quarter). */
    public static final double SHORTEN_BY = 0.25;
    /** A shortened turn still leaves at least this much time, so the children see the clock jump before the turn ends. */
    public static final int SHORTEN_LEAVES_AT_LEAST_SECONDS = 5;

    /**
     * The "end when most are done" rule. Only children who play count ({@code players}: not computer kings, not
     * children whose kingdom the computer took over after they left). With an odd number of them, more than half
     * done ends the turn at once. With an even number, half of them done cuts a quarter off the turn's full length
     * (a game without a turn clock has nothing to cut). Everyone done ends the turn anyway, with or without the option.
     */
    public Early early(int done, int players) {
        if (!endWhenMostDone || players <= 0 || done <= 0) {
            return Early.NONE;
        }
        if (players % 2 == 1) {
            return done * 2 > players ? Early.END : Early.NONE;
        }
        return done * 2 >= players && turnSeconds > 0 ? Early.SHORTEN : Early.NONE;
    }

    /**
     * After a turn the children read its summary, and the next turn's clock waits for them. It starts for everyone
     * once most of the children who play have closed the summary: more than half of them (1 of 1, 2 of 2, 2 of 3,
     * 3 of 4). Nobody counted (only computer kings, or children the computer took over) starts it at once.
     */
    public static boolean summaryRead(int read, int players) {
        return players <= 0 || read * 2 > players;
    }

    /** The clock starts anyway this long after the turn ended, so a child who walked away never holds up the game. */
    public static final int SUMMARY_WAIT_SECONDS = 30;

    /**
     * How long the given turn may last, in seconds; 0 when the game has no turn clock.
     * Turns 1 to {@link #WARMUP_TURNS} get 50% more (30 s becomes 45 s), later turns the chosen length.
     */
    public int secondsForTurn(int turn) {
        if (turnSeconds <= 0) {
            return 0;
        }
        return turn <= WARMUP_TURNS ? turnSeconds + turnSeconds / 2 : turnSeconds;
    }

    /** The longest the whole game can last on the turn clock, in seconds (every turn running to its end). */
    public int longestGameSeconds() {
        int sum = 0;
        for (int turn = 1; turn <= maxTurns; turn++) {
            sum += secondsForTurn(turn);
        }
        return sum;
    }

    /** 30-second turns (45 s in the first ten), 60 turns: the whole game fits in well under an hour. */
    public static RoomSettings defaults() {
        return new RoomSettings(30, 60, List.of(
                Controller.HUMAN, Controller.HUMAN, Controller.HUMAN,
                Controller.AI_PRO, Controller.AI_BEGINNER, Controller.AI_ADVANCED, Controller.AI_ADVANCED),
                Controller.AI_BEGINNER, false);
    }
}
