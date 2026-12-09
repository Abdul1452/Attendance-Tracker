import { expect, test } from '@playwright/test'

test('teacher marks a status, corrects it with a reason and sees the audit history', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Continue as a teacher' }).click()
  await expect(page.getByRole('heading', { name: /Good morning/ })).toBeVisible()
  await page.getByRole('button', { name: /^Attendance/ }).click()
  await expect(page.getByRole('heading', { name: 'Attendance roster' })).toBeVisible()

  const status = page.getByLabel('Attendance status for Riley Davis')
  await expect(status).toBeVisible()

  // Works whether the latest session already has a record for Riley (seeded history) or not (a new session).
  if (await status.inputValue() === '') {
    await status.selectOption('Absent')
    await expect(status).toHaveValue('Absent')
  }
  const target = (await status.inputValue()) === 'Excused' ? 'Late' : 'Excused'
  await status.selectOption(target)

  const save = page.getByRole('button', { name: 'Save correction' })
  await expect(save).toBeDisabled()
  await page.getByLabel('Reason for correction').fill('Medical note received from student services')
  await save.click()
  await expect(status).toHaveValue(target)

  await page.getByRole('button', { name: 'Attendance history for Riley Davis' }).click()
  const history = page.getByRole('dialog', { name: 'Attendance history for Riley Davis' })
  await expect(history.getByText(new RegExp(`→ ${target}`))).toBeVisible()
  await expect(history.getByText('Medical note received from student services')).toBeVisible()
})
