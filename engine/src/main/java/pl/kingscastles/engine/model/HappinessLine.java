package pl.kingscastles.engine.model;

import java.util.Map;

/** One reason for a kingdom's happiness, e.g. "+1 for 1 market". {@code key} is a translation key. */
public record HappinessLine(String key, int points, Map<String, Object> params) {
}
