import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { contact, emailDeletion } from '../src/lib/boards-strings.ts';

test('the contact address in the privacy text is a real one, not the placeholder', () => {
	expect(contact).toMatch(/^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/u);
	expect(contact).not.toMatch(/\.(?:invalid|example|test|localhost)$|@example\./u);
});

test('the privacy text says what the owner chose about deleting by email', () => {
	expect(['refused', 'on request']).toContain(emailDeletion);
});

test('the Deploy job publishes the Function that boards need', () => {
	const workflow = readFileSync('.github/workflows/checks.yml', 'utf8');
	const deploys = workflow.split(/\n {6}- /u).filter((step) => / pages deploy /u.test(step));
	expect(deploys).toHaveLength(2);
	expect(deploys.filter((step) => step.includes('working-directory: server\n'))).toEqual(deploys);
});
