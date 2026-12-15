-- Streak celebration texts in proper Arabic. Placeholders: {player_name} {streak} {days} (يومين / 3 أيام / 11 يومًا)
-- {streak_days} (يومين متتاليين / 3 أيام متتالية …) {points} {longest}. Only the two seeded rows are changed.
update public.celebration_messages set text = 'فتح الله عليك!'
 where milestone is null and text = 'ما شاء الله! {streak} أيام من الاستمرار';
update public.celebration_messages set text = 'فتح الله عليك يا {player_name}! أول ثمرة: {streak_days}'
 where milestone = 3 and text = 'أول ثمرة يا {player_name}! {streak} أيام متتالية';
