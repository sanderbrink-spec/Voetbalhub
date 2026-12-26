package nl.voetbalhub.app;

import java.text.ParsePosition;
import java.text.SimpleDateFormat;
import java.util.Locale;

final class FeedExpiry {
 private FeedExpiry() {}

 static boolean fresh(long cachedAt, long now, long maxAge) {
  return cachedAt > 0 && cachedAt <= now && now - cachedAt < maxAge;
 }

 // The API normalizes preview deadlines to UTC with millisecond precision.
 static long deadline(String value) {
  if (value == null || !value.matches("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{3})?(Z|[+-]\\d{2}:\\d{2})")) return 0;
  String pattern = value.indexOf('.') >= 0 ? "yyyy-MM-dd'T'HH:mm:ss.SSSXXX" : "yyyy-MM-dd'T'HH:mm:ssXXX";
  SimpleDateFormat parser = new SimpleDateFormat(pattern, Locale.US);
  parser.setLenient(false);
  ParsePosition position = new ParsePosition(0);
  java.util.Date date = parser.parse(value, position);
  return date != null && position.getIndex() == value.length() ? date.getTime() : 0;
 }
}
