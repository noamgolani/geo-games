import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { beachesIn } from './beaches';
import { answer, guess, matcher, newProgress, type Progress, reveal } from './engine';
import { unpack } from './streets';

const read = (name: string) => JSON.parse(readFileSync(`static/${name}`, 'utf8'));
const lookup = matcher(unpack(read('streets.json')), beachesIn(read('places.json')));

const answers = (start: Progress, ...texts: string[]) => {
	let progress = start;
	return texts.map((text) => {
		const result = guess(lookup, progress, text);
		({ progress } = result);
		return answer(result);
	});
};

test('a street is found once, and named again after that', () => {
	expect(answers(newProgress(), 'דיזנגוף', 'דיזנגוף')).toEqual(['found', 'again']);
});

test('a name that is not on the map is missed', () => {
	expect(answers(newProgress(), 'אין רחוב כזה')).toEqual(['missed']);
});

test('a beach on its own is answered as a beach, and a street with its beach as a street', () => {
	expect(answers(newProgress(), 'חוף גורדון', 'חוף גורדון')).toEqual(['beach', 'again']);
	expect(answers(newProgress(), 'גורדון')).toEqual(['found']);
});

test('in hard mode a street that does not touch the named ones is apart, and one that does is found', () => {
	expect(answers(newProgress(true), 'דיזנגוף', 'שינקין', 'גורדון')).toEqual([
		'found',
		'apart',
		'found'
	]);
});

test('in hard mode a street out of reach whose beach is new is answered as a beach', () => {
	expect(answers(newProgress(true), 'שינקין', 'גורדון', 'גורדון')).toEqual([
		'found',
		'beach',
		'apart'
	]);
});

test('after the streets are revealed a right name no longer scores, and a wrong one is still missed', () => {
	expect(answers(reveal(newProgress()), 'דיזנגוף', 'אין רחוב כזה')).toEqual(['over', 'missed']);
});
