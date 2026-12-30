{
	let saved;
	let note;
	try {
		saved = localStorage.getItem('language');
		note = localStorage.getItem('note');
	} catch {}
	const preferred = navigator.languages.map((tag) =>
		tag.toLowerCase().split('-')[0].replace('iw', 'he')
	);
	const language = [saved, ...preferred].find((code) => code === 'he' || code === 'en') ?? 'en';
	document.documentElement.lang = language;
	document.body.dir = language === 'he' ? 'rtl' : 'ltr';
	if (note === 'dismissed') document.documentElement.dataset.note = 'dismissed';
}
