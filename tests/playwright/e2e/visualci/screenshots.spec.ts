/*
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Screenshots of the main screens for VisualCI: light and dark, desktop and
// phone. Each run starts a fresh server, so everything that changes between
// runs is pinned: the files have fixed modification times, and the browser's
// clock starts at a fixed time (and keeps running, so timers still fire).

import type { Page } from '@playwright/test'

import { User } from '@nextcloud/e2e-test-server'
import { login } from '@nextcloud/e2e-test-server/playwright'
import { mkdir, uploadContent } from '../../support/utils/dav.ts'
import { test } from '../../support/fixtures/admin-session.ts'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const OUT = process.env.VISUALCI_OUT ?? 'visualci-out'
const NOW = new Date('2030-01-15T15:00:00Z')
// 14 Nov 2023, so every file reads "6 years ago".
const MTIME = 1_700_000_000
const admin = new User('admin', 'admin')

const SIZES = [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 },
]
const SCHEMES = ['light', 'dark'] as const

const SCREENS: { name: string, path: string, ready: string, scroll?: string }[] = [
	{ name: 'dashboard', path: 'apps/dashboard/', ready: '#app-dashboard' },
	{ name: 'files', path: 'apps/files/files?dir=/Apollo', ready: '[data-cy-files-list-row-name="Mission plan.md"]' },
	{ name: 'personal-settings', path: 'settings/user', ready: '#content' },
	{ name: 'security', path: 'settings/user/security', ready: '#app-tokens-table', scroll: '#app-tokens-table' },
	{ name: 'users', path: 'settings/users', ready: '#content' },
	{ name: 'theming', path: 'settings/admin/theming', ready: '#content' },
]

test.use({ timezoneId: 'UTC', locale: 'en-US' })

async function shoot(page: Page, name: string, width: number, scheme: string) {
	await page.waitForLoadState('networkidle')
	await page.evaluate(() => document.fonts.ready)
	const dir = join(OUT, name)
	mkdirSync(dir, { recursive: true })
	await page.screenshot({ path: join(dir, `${width}-${scheme}.png`), animations: 'disabled', caret: 'hide' })
}

test.beforeAll(async ({ request }) => {
	await login(request, admin)
	await mkdir(request, admin, '/Apollo').catch(() => {})
	await uploadContent(request, admin, '# Mission plan\n', 'text/markdown', '/Apollo/Mission plan.md', MTIME)
	await uploadContent(request, admin, 'name,role\nAldrin,LMP\n', 'text/csv', '/Apollo/Crew.csv', MTIME)
	await uploadContent(request, admin, 'Flight notes\n', 'text/plain', '/Apollo/Flight notes.txt', MTIME)
})

for (const size of SIZES) {
	for (const scheme of SCHEMES) {
		test(`main screens at ${size.width}px, ${scheme}`, async ({ page }) => {
			test.setTimeout(180_000)
			await page.setViewportSize(size)
			await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
			await page.clock.setSystemTime(NOW)
			for (const screen of SCREENS) {
				await page.goto(screen.path)
				await page.locator(screen.ready).first().waitFor()
				if (screen.scroll) {
					await page.locator(screen.scroll).first().evaluate((el) => el.scrollIntoView({ block: 'start' }))
				}
				await shoot(page, screen.name, size.width, scheme)
			}
		})

		test(`login at ${size.width}px, ${scheme}`, async ({ browser }) => {
			const context = await browser.newContext({ viewport: size, colorScheme: scheme, reducedMotion: 'reduce', timezoneId: 'UTC', locale: 'en-US' })
			const page = await context.newPage()
			await page.goto('login')
			await page.locator('form[name="login"], #login').first().waitFor()
			await shoot(page, 'login', size.width, scheme)
			await context.close()
		})
	}
}
