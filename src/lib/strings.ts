import type { Figures } from './figures.ts';

export const he = {
	title: 'תל אביב בעל פה',
	street_name: 'שם רחוב',
	street_placeholder: 'הקלידו שם של רחוב',
	found: (count: number) => `רחובות שנמצאו: ${count}`,
	map_label: 'מפת תל אביב-יפו',
	other_language: 'English',
	how_to_play:
		'הקלידו שם של רחוב בתל אביב-יפו, בעברית או באנגלית. כל רחוב שתמצאו יידלק על המפה. אין שעון ואין עונש על טעות.',
	how_to_play_dismiss: 'הבנתי',
	data_credit: 'נתונים: עיריית תל אביב-יפו',
	score: (f: Figures) => `${f.km} ק״מ, ${f.percent}% מהעיר, ${f.named} מתוך ${f.total} רחובות`,
	share: 'שיתוף',
	share_text: (f: Figures, url: string) =>
		`מצאתי ${f.named} רחובות בתל אביב-יפו, ${f.km} ק״מ (${f.percent}% מהעיר). כמה אתם מכירים? ${url}`,
	share_picture: (f: Figures) => [`${f.named} רחובות`, `${f.km} ק״מ · ${f.percent}% מהעיר`],
	save_picture: 'שמירת התמונה',
	copy_text: 'העתקת הטקסט',
	copied: 'הטקסט הועתק',
	close: 'סגירה'
};

export const en: typeof he = {
	title: 'Tel Aviv by heart',
	street_name: 'Street name',
	street_placeholder: 'Type a street name',
	found: (count: number) => `Streets found: ${count}`,
	map_label: 'Map of Tel Aviv-Yafo',
	other_language: 'עברית',
	how_to_play:
		'Type any street in Tel Aviv-Yafo, in Hebrew or English. Every street you name lights up on the map. No clock, no penalty for a wrong guess.',
	how_to_play_dismiss: 'Got it',
	data_credit: 'Data: Tel Aviv-Yafo Municipality',
	score: (f: Figures) => `${f.km} km, ${f.percent}% of the city, ${f.named} of ${f.total} streets`,
	share: 'Share',
	share_text: (f: Figures, url: string) =>
		`I named ${f.named} streets in Tel Aviv-Yafo, ${f.km} km (${f.percent}% of the city). How many do you know? ${url}`,
	share_picture: (f: Figures) => [`${f.named} streets`, `${f.km} km · ${f.percent}% of the city`],
	save_picture: 'Save picture',
	copy_text: 'Copy text',
	copied: 'Text copied',
	close: 'Close'
};
