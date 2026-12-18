const rounding = {
	maximumFractionDigits: 1,
	maximumSignificantDigits: 1,
	roundingPriority: 'morePrecision',
	roundingMode: 'trunc'
} as const;

const heDecimal = new Intl.NumberFormat('he', rounding);
const enDecimal = new Intl.NumberFormat('en', rounding);
const heCount = new Intl.NumberFormat('he');
const enCount = new Intl.NumberFormat('en');

export const he = {
	title: 'תל אביב בעל פה',
	street_name: 'שם רחוב',
	street_placeholder: 'הקלידו שם של רחוב',
	score: (km: number, percent: number, named: number, total: number) =>
		`${heDecimal.format(km)} ק״מ, ${heDecimal.format(percent)}% מהעיר, ${heCount.format(named)} מתוך ${heCount.format(total)} רחובות`,
	found: (more: number, km: number) => `${more > 0 ? ` ועוד ${more}` : ''} · ${km.toFixed(1)} ק״מ`,
	again: 'כבר מצאתם את ',
	missed: 'אין רחוב בשם הזה',
	map_label: 'מפת תל אביב-יפו',
	other_language: 'English',
	how_to_play:
		'הקלידו שם של רחוב בתל אביב-יפו, בעברית או באנגלית. כל רחוב שתמצאו יידלק על המפה. אין שעון ואין עונש על טעות.',
	how_to_play_dismiss: 'הבנתי',
	data_credit: 'נתונים: עיריית תל אביב-יפו',
	share: 'שיתוף',
	share_text: (km: number, percent: number, named: number, url: string) =>
		`מצאתי ${heCount.format(named)} רחובות בתל אביב-יפו, ${heDecimal.format(km)} ק״מ (${heDecimal.format(percent)}% מהעיר). כמה אתם מכירים? ${url}`,
	share_picture: (km: number, percent: number, named: number) => [
		`${heCount.format(named)} רחובות`,
		`${heDecimal.format(km)} ק״מ · ${heDecimal.format(percent)}% מהעיר`
	],
	save_picture: 'שמירת התמונה',
	copy_text: 'העתקת הטקסט',
	copied: 'הטקסט הועתק',
	close: 'סגירה'
};

export const en: typeof he = {
	title: 'Tel Aviv by heart',
	street_name: 'Street name',
	street_placeholder: 'Type a street name',
	score: (km: number, percent: number, named: number, total: number) =>
		`${enDecimal.format(km)} km, ${enDecimal.format(percent)}% of the city, ${enCount.format(named)} of ${enCount.format(total)} streets`,
	found: (more: number, km: number) =>
		`${more > 0 ? ` and ${more} more` : ''} · ${km.toFixed(1)} km`,
	again: 'Already named: ',
	missed: 'No street by that name',
	map_label: 'Map of Tel Aviv-Yafo',
	other_language: 'עברית',
	how_to_play:
		'Type any street in Tel Aviv-Yafo, in Hebrew or English. Every street you name lights up on the map. No clock, no penalty for a wrong guess.',
	how_to_play_dismiss: 'Got it',
	data_credit: 'Data: Tel Aviv-Yafo Municipality',
	share: 'Share',
	share_text: (km: number, percent: number, named: number, url: string) =>
		`I named ${enCount.format(named)} streets in Tel Aviv-Yafo, ${enDecimal.format(km)} km (${enDecimal.format(percent)}% of the city). How many do you know? ${url}`,
	share_picture: (km: number, percent: number, named: number) => [
		`${enCount.format(named)} streets`,
		`${enDecimal.format(km)} km · ${enDecimal.format(percent)}% of the city`
	],
	save_picture: 'Save picture',
	copy_text: 'Copy text',
	copied: 'Text copied',
	close: 'Close'
};
