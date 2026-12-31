import type { Beach } from './beaches.ts';
import { englishName } from './english.ts';
import type { Street } from './streets.ts';

const rounding = {
	maximumFractionDigits: 1,
	maximumSignificantDigits: 1,
	roundingPriority: 'morePrecision',
	roundingMode: 'trunc'
} as const;

export const heDecimal = new Intl.NumberFormat('he', rounding);
export const enDecimal = new Intl.NumberFormat('en', rounding);
export const heCount = new Intl.NumberFormat('he');
export const enCount = new Intl.NumberFormat('en');

const heMore = (more: number) => (more > 0 ? ` ועוד ${more}` : '');
const enMore = (more: number) => (more > 0 ? ` and ${more} more` : '');

export const he = {
	title: 'תל אביב בעל פה',
	street_name: 'שם רחוב, חוף או נמל',
	street_placeholder: 'הקלידו רחוב, חוף, נמל או גן',
	score: (km: number, percent: number, named: number, total: number) =>
		`${heDecimal.format(km)} ק״מ, ${heDecimal.format(percent)}% מהעיר, ${heCount.format(named)} מתוך ${heCount.format(total)} רחובות`,
	score_cells: (km: number, percent: number, named: number, total: number) => [
		[heDecimal.format(km), 'ק״מ'],
		[`${heDecimal.format(percent)}%`, 'מהעיר'],
		[heCount.format(named), `מתוך ${heCount.format(total)} רחובות`]
	],
	found: (more: number, km: number) => `${heMore(more)} · ${heDecimal.format(km)} ק״מ`,
	name: (street: Street) => street.he,
	beach: ({ he: name, shore, garden }: Beach, afterStreet: string | boolean = false) => {
		if (garden) return name === afterStreet ? 'הגן עצמו' : name;
		return `${shore ? '' : 'חוף '}${name}${shore && afterStreet ? ' על קו החוף' : ''}`;
	},
	also_beach: ' · וגם ',
	more_beaches: heMore,
	found_beach: (more: number, named: number, total: number, garden = false) =>
		`${heMore(more)} · ${garden ? 'גנים' : 'קו החוף'} ${named}/${total}`,
	reached_gardens: 'גנים ופארקים',
	beach_apart: (more: number) => `${heMore(more)} · הרחוב עוד לא נוגע`,
	again: 'כבר מצאתם את ',
	missed: 'אין רחוב, חוף או נמל בשם הזה',
	undrawn: 'לא הצלחנו להכין את התמונה. נסו לשתף שוב.',
	hard_mode: 'מצב קשה',
	hard_start: 'מתחילים בכל רחוב, ואז רק רחובות נוגעים',
	hard_placeholder: 'הקלידו רחוב נוגע, חוף או נמל',
	apart: 'השם נכון, אבל הרחוב עוד לא נוגע',
	map_label: 'מפת תל אביב-יפו',
	here: 'הצגת המיקום שלי',
	reached: 'שכונות וקו החוף',
	reached_beaches: 'קו החוף',
	reached_streets: (named: number, total: number) => `${named} מתוך ${total} רחובות`,
	all_streets: (total: number) => `כל ${total} השמות נמצאו`,
	neighbourhoods_complete: (count: number) => `${count} שכונות הושלמו`,
	other_language: 'English',
	how_to_play:
		'הקלידו שם של רחוב, חוף או נמל בתל אביב-יפו, בעברית או באנגלית. כל מה שתמצאו יידלק על המפה. אין שעון ואין עונש על טעות.',
	how_to_play_dismiss: 'הבנתי',
	data_credit: 'נתונים: עיריית תל אביב-יפו',
	start_over: 'התחלה מחדש',
	start_over_question: 'להתחיל מחדש?',
	start_over_body: 'כל מה שמצאתם במצב הזה יימחק.',
	start_over_yes: 'למחוק ולהתחיל',
	cancel: 'ביטול',
	share: 'שיתוף'
};

export const en: typeof he = {
	title: 'Tel\u{A0}Aviv by heart',
	street_name: 'Street, beach or port',
	street_placeholder: 'Street, beach, port or park',
	score: (km: number, percent: number, named: number, total: number) =>
		`${enDecimal.format(km)} km, ${enDecimal.format(percent)}% of the city, ${enCount.format(named)} of ${enCount.format(total)} streets`,
	score_cells: (km: number, percent: number, named: number, total: number) => [
		[enDecimal.format(km), 'km'],
		[`${enDecimal.format(percent)}%`, 'of the city'],
		[enCount.format(named), `of ${enCount.format(total)} streets`]
	],
	found: (more: number, km: number) => `${enMore(more)} · ${enDecimal.format(km)} km`,
	name: englishName,
	beach: ({ en: name, shore, garden }: Beach, afterStreet: string | boolean = false) =>
		garden ? name : `${name}${shore ? (afterStreet ? ' on the shore' : '') : ' beach'}`,
	also_beach: ' · and ',
	more_beaches: enMore,
	found_beach: (more: number, named: number, total: number, garden = false) =>
		`${enMore(more)} · ${garden ? 'gardens' : 'shore'} ${named} of ${total}`,
	reached_gardens: 'Gardens and parks',
	beach_apart: (more: number) => `${enMore(more)} · street not touching yet`,
	again: 'Already named: ',
	missed: 'No such street, beach or port',
	undrawn: 'We could not make the picture. Try sharing again.',
	hard_mode: 'Hard mode',
	hard_start: 'Any street first, then touching ones',
	hard_placeholder: 'Touching street, any beach or port',
	apart: 'Right name, but not touching yet',
	map_label: 'Map of Tel Aviv-Yafo',
	here: 'Show my location',
	reached: 'Neighbourhoods and shore',
	reached_beaches: 'Shore',
	reached_streets: (named: number, total: number) => `${named} of ${total} streets`,
	all_streets: (total: number) => `All ${total} names found`,
	neighbourhoods_complete: (count: number) => `${count} neighbourhoods complete`,
	other_language: 'עברית',
	how_to_play:
		'Type any street, beach or port in Tel Aviv-Yafo, in Hebrew or English. Everything you name lights up on the map. No clock, no penalty for a wrong guess.',
	how_to_play_dismiss: 'Got it',
	data_credit: 'Data: Tel Aviv-Yafo Municipality',
	start_over: 'Start over',
	start_over_question: 'Start over?',
	start_over_body: 'Everything you named in this mode will be cleared.',
	start_over_yes: 'Clear and start',
	cancel: 'Cancel',
	share: 'Share'
};
