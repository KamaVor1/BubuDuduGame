import assert from 'node:assert/strict'
import { test } from 'node:test'
import { houseEntry } from '../src/adapter/houses.ts'

const house = {
  id: 'post',
  mainPointOpen: progress => !!progress.parkBow,
  mainPointHint: 'Сначала открой мастерскую.',
  cookieHint: 'Чтобы открыть почту, нужна одна печенька.',
  openLabel: 'Открыта',
}
const parkBow = { latitudeDigits: '1', longitudeDigits: '2' }
const price = 'Домик · 1 🍪'

/** @Description Пока мастерская закрыта, поле объясняет, куда идти, при любом балансе. */
test(function closedMainPointExplainsHowToUnlockHouse() {
  for (const cookies of [0, 1]) {
    assert.deepEqual(houseEntry(house, { cookies }),
      { open: false, blocked: house.mainPointHint, canBuy: false, price })
  }
})

/** @Description Для первой покупки нужна одна печенька, в том числе в старом сохранении без списка домиков. */
test(function firstVisitChecksBalanceForThisHouse() {
  for (const ownership of [{}, { openedHouses: [] }, { openedHouses: ['cinema'] }]) {
    assert.deepEqual(houseEntry(house, { ...ownership, parkBow, cookies: 0 }),
      { open: false, blocked: house.cookieHint, canBuy: false, price })
    assert.deepEqual(houseEntry(house, { ...ownership, parkBow, cookies: 1 }),
      { open: false, blocked: undefined, canBuy: true, price })
  }
})

/** @Description Оплаченный домик доступен и при нулевом балансе, цена и повторная покупка скрыты. */
test(function paidHouseAllowsFreeReentry() {
  for (const cookies of [0, 1]) {
    assert.deepEqual(houseEntry(house, { openedHouses: ['post'], parkBow, cookies }),
      { open: true, blocked: undefined, canBuy: false, price: 'Открыта' })
  }
})
