package pl.kingscastles.engine.model;

/** Small enums kept together. */
public final class Enums {
    private Enums() {
    }

    public enum TaxRate {
        LOW(2), MEDIUM(3), HIGH(4);

        public final int goldPerFamily;

        TaxRate(int goldPerFamily) {
            this.goldPerFamily = goldPerFamily;
        }
    }

    public enum Mood { HAPPY, NORMAL, SAD }

    public enum Controller { HUMAN, AI_BEGINNER, AI_ADVANCED, AI_PRO }

    public enum TreatyType { PACT, TRADE, ALLIANCE }
}
