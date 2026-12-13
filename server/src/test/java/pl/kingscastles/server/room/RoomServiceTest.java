package pl.kingscastles.server.room;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.kingscastles.engine.model.Enums.Controller;
import pl.kingscastles.engine.model.Enums.TaxRate;
import pl.kingscastles.engine.model.Kingdom;
import pl.kingscastles.engine.order.Order;
import pl.kingscastles.server.room.RoomService.GameException;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class RoomServiceTest {
    @TempDir
    Path dir;

    private static final RoomSettings TWO_CHILDREN_NO_CLOCK = new RoomSettings(0, 10, List.of(
            Controller.HUMAN, Controller.HUMAN, Controller.AI_BEGINNER, Controller.AI_ADVANCED,
            Controller.AI_PRO, Controller.AI_BEGINNER, Controller.AI_ADVANCED), Controller.AI_BEGINNER);

    private RoomService service() {
        RoomService s = new RoomService(new RoomStore(dir.toString()));
        s.loadSavedRooms();
        return s;
    }

    @Test
    void childrenJoinFreeChildSeatsOnlyAndTheRoomFillsUp() {
        RoomService s = service();
        Room room = s.create(TWO_CHILDREN_NO_CLOCK);
        assertEquals(6, room.code().length());
        Player ania = s.join(room.code(), " Ania ");
        Player bartek = s.join(room.code(), "Bartek");
        assertEquals("Ania", ania.name());
        assertEquals(0, ania.seat());
        assertEquals(1, bartek.seat());
        assertEquals("error.roomFull", assertThrows(GameException.class, () -> s.join(room.code(), "Ola")).key);
        assertEquals("error.badName", assertThrows(GameException.class, () -> s.join(room.code(), "  ")).key);
        assertEquals("error.noSuchRoom", assertThrows(GameException.class, () -> s.join("000000x", "Ola")).key);
    }

    @Test
    void theKingdomNameIsOptionalAndThePictureIsOneOfTwenty() {
        RoomService s = service();
        Room room = s.create(TWO_CHILDREN_NO_CLOCK);
        assertEquals("error.badRealm", assertThrows(GameException.class,
                () -> s.join(room.code(), "Ania", "x".repeat(25), 0)).key);
        assertEquals("error.badRequest", assertThrows(GameException.class,
                () -> s.join(room.code(), "Ania", "", 20)).key);
        Player ania = s.join(room.code(), "Ania", "  Słoneczna Dolina ", 7);
        Player bartek = s.join(room.code(), "Bartek", "   ", 2);
        assertEquals("Słoneczna Dolina", ania.realm());
        assertEquals(7, ania.avatar());
        assertNull(bartek.realm(), "an empty name keeps the kingdom's own name");
    }

    @Test
    void onlyTheHostStartsAndNobodyJoinsAfterwards() {
        RoomService s = service();
        Room room = s.create(TWO_CHILDREN_NO_CLOCK);
        s.join(room.code(), "Ania");
        assertEquals("error.notHost", assertThrows(GameException.class, () -> s.start(room.code(), "nope")).key);
        s.start(room.code(), room.record.hostToken);
        assertEquals(RoomRecord.Status.PLAYING, room.record.status);
        assertEquals("error.gameStarted", assertThrows(GameException.class, () -> s.join(room.code(), "Ola")).key);

        // the empty child seat is played by the computer, so there are still seven kingdoms
        assertEquals(7, room.game.state().kingdoms.size());
        assertEquals(1, room.game.state().kingdoms.values().stream().filter(Kingdom::isHuman).count());
    }

    @Test
    void theTurnEndsWhenEveryChildIsReady() {
        RoomService s = service();
        Room room = s.create(TWO_CHILDREN_NO_CLOCK);
        Player ania = s.join(room.code(), "Ania");
        Player bartek = s.join(room.code(), "Bartek");
        s.start(room.code(), room.record.hostToken);
        List<RoomService.Change> changes = new ArrayList<>();
        s.addListener((r, c) -> changes.add(c));

        assertTrue(s.submitOrders(room.code(), ania.token(), List.of(new Order.SetTax(TaxRate.HIGH))).isEmpty());
        s.ready(room.code(), ania.token(), true);
        assertEquals(1, room.game.state().turn, "still waiting for Bartek");

        s.ready(room.code(), bartek.token(), true);
        assertEquals(2, room.game.state().turn);
        assertTrue(room.ready().isEmpty());
        assertEquals(TaxRate.HIGH, room.game.state().kingdom("fox").tax);
        assertTrue(room.lastReport().isPresent());
        assertEquals(List.of(RoomService.Change.ORDERS, RoomService.Change.READY,
                RoomService.Change.READY, RoomService.Change.TURN), changes);
    }

    @Test
    void wrongOrdersComeBackAsProblemsAndAreNotKept() {
        RoomService s = service();
        Room room = s.create(TWO_CHILDREN_NO_CLOCK);
        Player ania = s.join(room.code(), "Ania");
        s.start(room.code(), room.record.hostToken);
        var problems = s.submitOrders(room.code(), ania.token(), List.of(new Order.Build(9999, pl.kingscastles.engine.model.BuildingType.MARKET)));
        assertFalse(problems.isEmpty());
        assertTrue(room.game.ordersOf("fox").isEmpty());
        assertEquals("error.notInRoom",
                assertThrows(GameException.class, () -> s.ready(room.code(), "stranger", true)).key);
    }

    @Test
    void aTurnEndsOnlyOnceWhenTheClockAndTheHostHitAtTheSameMoment() {
        RoomService s = service();
        Room room = s.create(TWO_CHILDREN_NO_CLOCK);
        s.join(room.code(), "Ania");
        s.start(room.code(), room.record.hostToken);
        s.endTurn(room, 1);
        s.endTurn(room, 1);
        assertEquals(2, room.game.state().turn);
        assertEquals(1, room.record.turns.size());
    }

    @Test
    void theClockEndsTheTurn() throws Exception {
        RoomService s = service();
        Room room = s.create(new RoomSettings(30, 10, TWO_CHILDREN_NO_CLOCK.seats(), Controller.AI_BEGINNER));
        s.join(room.code(), "Ania");
        s.start(room.code(), room.record.hostToken);
        assertNotNull(room.turnEndsAt());
        assertNotNull(room.timer);
        assertTrue(room.timer.getDelay(java.util.concurrent.TimeUnit.SECONDS) > 25);
        room.timer.cancel(false);
        // run what the clock would run
        s.endTurn(room, 1);
        assertEquals(2, room.game.state().turn);
        assertNotNull(room.timer, "a new clock starts for turn 2");
        s.stop();
    }

    @Test
    void theFirstTenTurnsGetHalfAsMuchTimeAgain() {
        RoomService s = service();
        Room room = s.create(new RoomSettings(30, 20, TWO_CHILDREN_NO_CLOCK.seats(), Controller.AI_BEGINNER));
        Player ania = s.join(room.code(), "Ania");
        s.start(room.code(), room.record.hostToken);
        for (int turn = 1; turn <= 12; turn++) {
            if (turn > 1) {
                s.summaryRead(room.code(), ania.token());
            }
            long delay = room.timer.getDelay(java.util.concurrent.TimeUnit.SECONDS);
            long shown = (room.turnEndsAt() - System.currentTimeMillis()) / 1000;
            if (turn <= RoomSettings.WARMUP_TURNS) {
                assertTrue(delay > 40 && delay <= 45, "turn " + turn + " lasts 45 s, was " + delay);
                assertTrue(shown > 40 && shown <= 45, "the screens show 45 s in turn " + turn);
            } else {
                assertTrue(delay > 25 && delay <= 30, "turn " + turn + " lasts 30 s, was " + delay);
                assertTrue(shown > 25 && shown <= 30, "the screens show 30 s in turn " + turn);
            }
            s.endTurn(room, turn);
        }
        s.stop();
    }

    @Test
    void aSavedGameComesBackExactlyAfterARestart() throws Exception {
        RoomService s = service();
        Room room = s.create(TWO_CHILDREN_NO_CLOCK);
        Player ania = s.join(room.code(), "Ania");
        Player bartek = s.join(room.code(), "Bartek");
        s.start(room.code(), room.record.hostToken);
        for (int t = 0; t < 4; t++) {
            s.submitOrders(room.code(), ania.token(), List.of(new Order.SetTax(t % 2 == 0 ? TaxRate.HIGH : TaxRate.LOW)));
            s.ready(room.code(), ania.token(), true);
            s.ready(room.code(), bartek.token(), true);
        }
        assertTrue(Files.exists(dir.resolve(room.code() + ".json")));

        RoomService restarted = service();
        Room back = restarted.room(room.code());
        assertEquals(RoomRecord.Status.PLAYING, back.record.status);
        assertEquals(room.game.state().turn, back.game.state().turn);
        for (Kingdom k : room.game.state().kingdoms.values()) {
            Kingdom k2 = back.game.state().kingdom(k.id);
            assertEquals(k.gold, k2.gold, k.id + " gold");
            assertEquals(k.food, k2.food, k.id + " food");
            assertEquals(k.tax, k2.tax, k.id + " tax");
            assertEquals(k.overlord, k2.overlord, k.id + " overlord");
        }
        assertEquals(room.game.state().units.size(), back.game.state().units.size());
        assertEquals(bartek.name(), back.player(bartek.token()).orElseThrow().name());
    }

    @Test
    void aWholeGamePlaysToTheEnd() {
        RoomService s = service();
        Room room = s.create(TWO_CHILDREN_NO_CLOCK);
        Player ania = s.join(room.code(), "Ania");
        s.start(room.code(), room.record.hostToken);
        for (int t = 0; t < 10 && room.record.status == RoomRecord.Status.PLAYING; t++) {
            s.hostEndTurn(room.code(), room.record.hostToken);
        }
        assertEquals(RoomRecord.Status.FINISHED, room.record.status);
        assertFalse(room.game.state().winners.isEmpty());
        assertEquals("error.notPlaying",
                assertThrows(GameException.class, () -> s.ready(room.code(), ania.token(), true)).key);
    }

    @Test
    void theServerKeepsAtMostSoManyRoomsAndForgetsIdleOnes() throws Exception {
        RoomService s = new RoomService(new RoomStore(dir.toString()), 2, 14);
        s.loadSavedRooms();
        Room a = s.create(TWO_CHILDREN_NO_CLOCK);
        s.create(TWO_CHILDREN_NO_CLOCK);
        assertEquals("error.serverFull", assertThrows(GameException.class, () -> s.create(TWO_CHILDREN_NO_CLOCK)).key);

        long inFifteenDays = System.currentTimeMillis() + java.util.concurrent.TimeUnit.DAYS.toMillis(15);
        assertEquals(2, s.removeIdleRooms(inFifteenDays));
        assertEquals(0, s.roomCount());
        assertFalse(Files.exists(dir.resolve(a.code() + ".json")), "the saved file goes too");
        assertNotNull(s.create(TWO_CHILDREN_NO_CLOCK), "there is room again");
    }

    @Test
    void aRoomThatIsStillPlayedIsNotForgotten() {
        RoomService s = new RoomService(new RoomStore(dir.toString()), 10, 14);
        s.loadSavedRooms();
        Room room = s.create(TWO_CHILDREN_NO_CLOCK);
        long inTenDays = System.currentTimeMillis() + java.util.concurrent.TimeUnit.DAYS.toMillis(10);
        assertEquals(0, s.removeIdleRooms(inTenDays));
        assertSame(room, s.room(room.code()));
    }

    @Test
    void idleRoomsOnTheDiskAreNotLoadedAfterARestart() throws Exception {
        RoomService first = service();
        Room room = first.create(TWO_CHILDREN_NO_CLOCK);
        Path file = dir.resolve(room.code() + ".json");
        String old = Files.readString(file).replaceAll("\"updatedAt\":\\d+", "\"updatedAt\":1")
                .replaceAll("\"createdAt\":\\d+", "\"createdAt\":1");
        Files.writeString(file, old);
        RoomService second = service();
        assertEquals(0, second.roomCount());
        assertFalse(Files.exists(file));
    }

    // ------------------------------------------------------------------ freezing a game

    private static final RoomSettings TWO_CHILDREN_30_SECONDS =
            new RoomSettings(30, 10, TWO_CHILDREN_NO_CLOCK.seats(), Controller.AI_BEGINNER);

    @Test
    void aFrozenGameStopsTheClockAndWaitsUntilSomeoneCarriesOn() {
        RoomService s = service();
        Room room = s.create(TWO_CHILDREN_30_SECONDS);
        Player ania = s.join(room.code(), "Ania");
        Player bartek = s.join(room.code(), "Bartek");
        s.start(room.code(), room.record.hostToken);
        s.submitOrders(room.code(), ania.token(), List.of(new Order.SetTax(TaxRate.HIGH)));
        s.ready(room.code(), bartek.token(), true);
        List<RoomService.Change> changes = new ArrayList<>();
        s.addListener((r, c) -> changes.add(c));

        assertEquals("error.notInRoom", assertThrows(GameException.class, () -> s.pause(room.code(), "stranger", true)).key);
        s.pause(room.code(), ania.token(), true);
        assertTrue(room.paused());
        assertEquals("fox", room.record.pausedBy);
        assertNull(room.turnEndsAt(), "the clock stands still");
        assertNull(room.timer);
        assertTrue(room.ready().isEmpty(), "Bartek presses Ready again after the break");
        assertEquals(List.of(RoomService.Change.PAUSE), changes);

        assertEquals("error.paused", assertThrows(GameException.class, () -> s.ready(room.code(), ania.token(), true)).key);
        assertEquals("error.paused", assertThrows(GameException.class,
                () -> s.submitOrders(room.code(), ania.token(), List.of(new Order.SetTax(TaxRate.LOW)))).key);
        assertEquals("error.paused", assertThrows(GameException.class,
                () -> s.hostEndTurn(room.code(), room.record.hostToken)).key);
        s.endTurn(room, 1);
        assertEquals(1, room.game.state().turn, "a clock that was already running does not end a frozen turn");

        s.pause(room.code(), ania.token(), true);
        assertEquals(1, changes.size(), "freezing a frozen game changes nothing");

        long before = System.currentTimeMillis();
        s.pause(room.code(), room.record.hostToken, false);
        assertFalse(room.paused());
        assertNull(room.record.pausedBy);
        assertTrue(room.turnEndsAt() >= before + 29_000, "the turn gets its full time again");
        assertNotNull(room.timer);
        assertEquals(List.of(new Order.SetTax(TaxRate.HIGH)), room.game.ordersOf("fox"), "Ania's move is still there");
        s.stop();
    }

    @Test
    void aFrozenGameStaysFrozenAfterARestartWithItsOrders() {
        RoomService s = service();
        Room room = s.create(TWO_CHILDREN_30_SECONDS);
        Player ania = s.join(room.code(), "Ania");
        s.start(room.code(), room.record.hostToken);
        s.hostEndTurn(room.code(), room.record.hostToken);
        s.submitOrders(room.code(), ania.token(), List.of(new Order.SetTax(TaxRate.LOW)));
        s.pause(room.code(), room.record.hostToken, true);
        assertEquals(RoomRecord.BY_HOST, room.record.pausedBy);
        s.stop();

        RoomService restarted = service();
        Room back = restarted.room(room.code());
        assertTrue(back.paused());
        assertEquals(2, back.game.state().turn);
        assertNull(back.turnEndsAt());
        assertNull(back.timer);
        assertNull(back.autoPause, "a frozen game needs no automatic pause");
        assertEquals(List.of(new Order.SetTax(TaxRate.LOW)), back.game.ordersOf("fox"));

        restarted.pause(room.code(), ania.token(), false);
        assertNotNull(back.turnEndsAt());
        assertNull(back.record.pausedOrders, "nothing is kept twice once the game runs again");
        restarted.stop();
    }

    @Test
    void aFrozenGameIsKeptLongerThanAnIdleOne() {
        RoomService s = new RoomService(new RoomStore(dir.toString()), 10, 14, 30, 90);
        s.loadSavedRooms();
        Room frozen = s.create(TWO_CHILDREN_30_SECONDS);
        s.join(frozen.code(), "Ania");
        s.start(frozen.code(), frozen.record.hostToken);
        s.pause(frozen.code(), frozen.record.hostToken, true);
        Room idle = s.create(TWO_CHILDREN_NO_CLOCK);

        long day = java.util.concurrent.TimeUnit.DAYS.toMillis(1);
        assertEquals(1, s.removeIdleRooms(System.currentTimeMillis() + 15 * day));
        assertEquals("error.noSuchRoom", assertThrows(GameException.class, () -> s.room(idle.code())).key);
        assertSame(frozen, s.room(frozen.code()), "a two-week break does not lose the game");
        assertEquals(1, s.removeIdleRooms(System.currentTimeMillis() + 31 * day));
        s.stop();
    }

    @Test
    void aTimedGameFreezesItselfWhenEveryoneHasLeft() throws Exception {
        RoomService s = new RoomService(new RoomStore(dir.toString()), 10, 14, 30, 1);
        s.loadSavedRooms();
        Room room = s.create(TWO_CHILDREN_30_SECONDS);
        Player ania = s.join(room.code(), "Ania");
        s.start(room.code(), room.record.hostToken);
        s.connected(room.code());
        s.connected(room.code());
        s.disconnected(room.code());
        assertNull(room.autoPause, "one screen is still here");

        // a reload: the screen goes and comes back within the wait, nothing freezes
        s.disconnected(room.code());
        assertNotNull(room.autoPause);
        s.connected(room.code());
        assertNull(room.autoPause);

        s.disconnected(room.code());
        long until = System.currentTimeMillis() + 5_000;
        while (!room.paused() && System.currentTimeMillis() < until) {
            Thread.sleep(50);
        }
        assertTrue(room.paused());
        assertEquals(RoomRecord.BY_NOBODY, room.record.pausedBy);
        assertNull(room.turnEndsAt());

        // when someone comes back they press Resume, and the clock starts again
        s.connected(room.code());
        assertTrue(room.paused(), "coming back does not start the clock by itself");
        s.pause(room.code(), ania.token(), false);
        assertNotNull(room.turnEndsAt());
        s.stop();
    }

    @Test
    void aGameWithoutAClockNeverFreezesByItself() {
        RoomService s = new RoomService(new RoomStore(dir.toString()), 10, 14, 30, 1);
        s.loadSavedRooms();
        Room room = s.create(TWO_CHILDREN_NO_CLOCK);
        s.join(room.code(), "Ania");
        s.start(room.code(), room.record.hostToken);
        s.connected(room.code());
        s.disconnected(room.code());
        assertNull(room.autoPause, "without a turn clock nothing happens while everyone is away");
        s.stop();
    }

    @Test
    void freezingInALoopIsStoppedSoTheDiskStaysCalm() {
        RoomService s = service();
        Room room = s.create(TWO_CHILDREN_NO_CLOCK);
        Player ania = s.join(room.code(), "Ania");
        s.start(room.code(), room.record.hostToken);
        for (int i = 0; i < RoomService.PAUSES_PER_WINDOW; i++) {
            s.pause(room.code(), ania.token(), i % 2 == 0);
        }
        assertEquals("error.tooFast", assertThrows(GameException.class, () -> s.pause(room.code(), ania.token(), true)).key);
        room.pauseWindowStart -= RoomService.PAUSE_WINDOW_MILLIS + 1;
        s.pause(room.code(), ania.token(), true);
        assertTrue(room.paused(), "a minute later it works again");
        s.stop();
    }

    // ------------------------------------------------------------------ "end the turn when most are done"

    private static RoomSettings children(int count, int turnSeconds, boolean most) {
        List<Controller> seats = new ArrayList<>();
        for (int i = 0; i < 7; i++) {
            seats.add(i < count ? Controller.HUMAN : Controller.AI_BEGINNER);
        }
        return new RoomSettings(turnSeconds, 20, seats, Controller.AI_BEGINNER, most);
    }

    private List<Player> startWith(RoomService s, Room room, int count) {
        List<Player> players = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            players.add(s.join(room.code(), "Child" + i));
        }
        s.start(room.code(), room.record.hostToken);
        return players;
    }

    @Test
    void threeChildrenTheTurnEndsWhenTwoAreDone() {
        RoomService s = service();
        Room room = s.create(children(3, 60, true));
        List<Player> p = startWith(s, room, 3);
        s.ready(room.code(), p.get(0).token(), true);
        assertEquals(1, room.game.state().turn, "one of three is not most");
        s.ready(room.code(), p.get(1).token(), true);
        assertEquals(2, room.game.state().turn, "two of three end the turn, the clock does not matter");
        s.stop();
    }

    @Test
    void withoutTheOptionThreeChildrenWaitForTheThird() {
        RoomService s = service();
        Room room = s.create(children(3, 60, false));
        List<Player> p = startWith(s, room, 3);
        s.ready(room.code(), p.get(0).token(), true);
        s.ready(room.code(), p.get(1).token(), true);
        assertEquals(1, room.game.state().turn);
        assertFalse(room.shortened());
        s.stop();
    }

    @Test
    void fourChildrenHalfDoneCutAQuarterOffTheFullTurn() {
        RoomService s = service();
        Room room = s.create(children(4, 60, true));
        List<Player> p = startWith(s, room, 4);
        long full = room.turnEndsAt() - room.turnStartedAt;
        assertEquals(90_000, full, "turn 1 is a warm-up turn: 60 s + half");

        s.ready(room.code(), p.get(0).token(), true);
        assertEquals(room.turnStartedAt + full, room.turnEndsAt(), "one of four changes nothing");
        assertFalse(room.shortened());

        s.ready(room.code(), p.get(1).token(), true);
        assertEquals(1, room.game.state().turn, "half done does not end the turn");
        assertTrue(room.shortened());
        assertEquals(room.turnStartedAt + 67_500, room.turnEndsAt(), "90 s minus a quarter is 67.5 s");
        long delay = room.timer.getDelay(java.util.concurrent.TimeUnit.MILLISECONDS);
        assertTrue(delay > 60_000 && delay <= 67_500, "the clock was moved too, was " + delay);

        // taking Ready back and pressing it again does not cut a second time
        s.ready(room.code(), p.get(1).token(), false);
        s.ready(room.code(), p.get(1).token(), true);
        assertEquals(room.turnStartedAt + 67_500, room.turnEndsAt());

        s.ready(room.code(), p.get(2).token(), true);
        s.ready(room.code(), p.get(3).token(), true);
        assertEquals(2, room.game.state().turn, "everyone done still ends the turn at once");
        assertFalse(room.shortened(), "the next turn starts whole");
        for (int i = 0; i < 3; i++) {
            s.summaryRead(room.code(), p.get(i).token());
        }
        assertEquals(room.turnStartedAt + 90_000, room.turnEndsAt());
        s.stop();
    }

    @Test
    void aTurnCutLateStillLeavesAFewSeconds() {
        RoomService s = service();
        Room room = s.create(children(2, 30, true));
        List<Player> p = startWith(s, room, 2);
        // pretend 40 of the 45 seconds have gone: a quarter off would already be over
        room.turnStartedAt -= 40_000;
        room.turnEndsAt -= 40_000;
        long before = System.currentTimeMillis();
        s.ready(room.code(), p.get(0).token(), true);
        assertEquals(1, room.game.state().turn);
        assertTrue(room.turnEndsAt() >= before + 5_000 - 1, "at least 5 s are left");
        assertTrue(room.turnEndsAt() <= room.turnStartedAt + 45_000, "but never more than the turn had");
        s.stop();
    }

    @Test
    void aCutTurnGetsItsFullTimeAgainAfterAFreeze() {
        RoomService s = service();
        Room room = s.create(children(2, 30, true));
        List<Player> p = startWith(s, room, 2);
        s.ready(room.code(), p.get(0).token(), true);
        assertTrue(room.shortened());
        s.pause(room.code(), p.get(1).token(), true);
        s.pause(room.code(), p.get(1).token(), false);
        assertFalse(room.shortened());
        assertTrue(room.ready().isEmpty());
        assertEquals(room.turnStartedAt + 45_000, room.turnEndsAt());
        s.stop();
    }

    @Test
    void childrenOnAutopilotDoNotCount() {
        RoomService s = service();
        Room room = s.create(children(4, 60, true));
        List<Player> p = startWith(s, room, 4);
        // the fourth child left long ago: the computer plays for them, three children are left, an odd number
        room.game.state().kingdom(Room.kingdomOfSeat(3)).autopilot = true;
        s.ready(room.code(), p.get(0).token(), true);
        s.ready(room.code(), p.get(1).token(), true);
        assertEquals(2, room.game.state().turn, "two of the three who play are most");
        s.stop();
    }
    // ------------------------------------------------------------------ the clock waits for the turn summary

    private static void allReady(RoomService s, Room room, List<Player> p) {
        for (Player x : p) {
            s.ready(room.code(), x.token(), true);
        }
    }

    @Test
    void theNextTurnsClockWaitsUntilMostChildrenHaveClosedTheSummary() {
        RoomService s = service();
        Room room = s.create(children(3, 30, false));
        List<Player> p = startWith(s, room, 3);
        assertNotNull(room.turnEndsAt(), "turn 1 has no summary before it: its clock starts with the game");
        allReady(s, room, p);
        assertEquals(2, room.game.state().turn);
        assertTrue(room.waitingForSummary());
        assertNull(room.turnEndsAt(), "the clock waits while the children read what happened");
        List<RoomService.Change> changes = new ArrayList<>();
        s.addListener((r, c) -> changes.add(c));

        s.summaryRead(room.code(), p.get(0).token());
        s.summaryRead(room.code(), p.get(0).token());
        assertNull(room.turnEndsAt(), "one of three is not most, closing twice counts once");
        assertEquals(java.util.Set.of(Room.kingdomOfSeat(0)), room.summaryRead());

        long before = System.currentTimeMillis();
        s.summaryRead(room.code(), p.get(1).token());
        assertFalse(room.waitingForSummary(), "two of three start the clock, for the third too");
        assertTrue(room.turnEndsAt() >= before + 45_000, "turn 2 gets its whole time from now: 30 s + half");
        assertEquals(List.of(RoomService.Change.READY, RoomService.Change.READY), changes, "everyone hears it, a second close is silent");

        s.summaryRead(room.code(), p.get(2).token());
        assertFalse(room.waitingForSummary(), "closing it late changes nothing");
        s.stop();
    }

    @Test
    void twoChildrenBothCloseTheSummary() {
        RoomService s = service();
        Room room = s.create(children(2, 30, false));
        List<Player> p = startWith(s, room, 2);
        allReady(s, room, p);
        s.summaryRead(room.code(), p.get(0).token());
        assertNull(room.turnEndsAt(), "one of two is half, not most");
        s.summaryRead(room.code(), p.get(1).token());
        assertNotNull(room.turnEndsAt());
        s.stop();
    }

    @Test
    void theClockStartsAnywayAfterHalfAMinute() {
        RoomService s = service();
        Room room = s.create(children(2, 30, false));
        List<Player> p = startWith(s, room, 2);
        allReady(s, room, p);
        long delay = room.timer.getDelay(java.util.concurrent.TimeUnit.SECONDS);
        assertTrue(delay > 25 && delay <= RoomSettings.SUMMARY_WAIT_SECONDS, "was " + delay);
        room.timer.cancel(false);
        // a stale wake-up (from before a freeze) does nothing
        s.summaryTimeUp(room, room.clockRun - 1);
        assertNull(room.turnEndsAt());
        // run what the clock would run
        s.summaryTimeUp(room, room.clockRun);
        assertFalse(room.waitingForSummary());
        assertNotNull(room.turnEndsAt());
        s.stop();
    }

    @Test
    void childrenMayGiveOrdersWhileOthersReadAndTheirReadyCounts() {
        RoomService s = service();
        Room room = s.create(children(4, 60, true));
        List<Player> p = startWith(s, room, 4);
        allReady(s, room, p);
        assertTrue(s.submitOrders(room.code(), p.get(0).token(), List.of(new Order.SetTax(TaxRate.HIGH))).isEmpty());
        s.ready(room.code(), p.get(0).token(), true);
        s.ready(room.code(), p.get(1).token(), true);
        assertFalse(room.shortened(), "nothing to cut while the clock waits");
        for (int i = 0; i < 3; i++) {
            s.summaryRead(room.code(), p.get(i).token());
        }
        assertTrue(room.shortened(), "half of four were already done: the turn starts a quarter shorter");
        assertEquals(room.turnStartedAt + 67_500, room.turnEndsAt(), "turn 2 is a warm-up turn: 90 s minus a quarter");

        s.ready(room.code(), p.get(2).token(), true);
        s.ready(room.code(), p.get(3).token(), true);
        assertEquals(3, room.game.state().turn, "everyone done ends the turn, as before");
        s.stop();
    }

    @Test
    void aFreezeWhileReadingStartsTheWholeClockOnResume() {
        RoomService s = service();
        Room room = s.create(children(3, 30, false));
        List<Player> p = startWith(s, room, 3);
        allReady(s, room, p);
        s.pause(room.code(), p.get(0).token(), true);
        assertFalse(room.waitingForSummary());
        s.summaryRead(room.code(), p.get(1).token());
        assertTrue(room.summaryRead().isEmpty(), "closing the summary while frozen changes nothing");
        s.pause(room.code(), p.get(0).token(), false);
        assertNotNull(room.turnEndsAt(), "Resume starts the clock, as it always did");
        assertFalse(room.waitingForSummary());
        s.stop();
    }

    @Test
    void withoutAClockOrWithoutChildrenNothingWaits() {
        RoomService s = service();
        Room room = s.create(TWO_CHILDREN_NO_CLOCK);
        Player ania = s.join(room.code(), "Ania");
        s.start(room.code(), room.record.hostToken);
        s.ready(room.code(), ania.token(), true);
        assertEquals(2, room.game.state().turn);
        assertFalse(room.waitingForSummary(), "no clock, nothing to hold back");

        Room other = s.create(children(1, 30, false));
        List<Player> p = startWith(s, other, 1);
        other.game.state().kingdom(Room.kingdomOfSeat(0)).autopilot = true;
        s.hostEndTurn(other.code(), other.record.hostToken);
        assertFalse(other.waitingForSummary(), "only the computer plays: nobody reads, the clock runs");
        assertNotNull(other.turnEndsAt());
        assertEquals("error.notInRoom", assertThrows(GameException.class, () -> s.summaryRead(other.code(), "stranger")).key);
        s.stop();
    }

    @Test
    void childrenOnAutopilotDoNotHoldTheClock() {
        RoomService s = service();
        Room room = s.create(children(3, 30, false));
        List<Player> p = startWith(s, room, 3);
        room.game.state().kingdom(Room.kingdomOfSeat(2)).autopilot = true;
        s.ready(room.code(), p.get(0).token(), true);
        s.ready(room.code(), p.get(1).token(), true);
        s.summaryRead(room.code(), p.get(0).token());
        assertNull(room.turnEndsAt(), "one of the two who play is not most");
        s.summaryRead(room.code(), p.get(1).token());
        assertNotNull(room.turnEndsAt());
        s.stop();
    }
}
