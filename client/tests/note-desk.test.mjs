import test from 'node:test'
import assert from 'node:assert/strict'
import { TornLetter, cipher, pieceWidth, pieceHeight } from '../src/domain/letter.ts'

/** @Description Две соседние части можно соединить вдали от центра, сдвинуть парой и достроить лист. */
test(function assembleFromAnySeam() {
  const letter = new TornLetter()
  const place = (i,x,y) => letter.move(i,x-letter.pieces[i].x,y-letter.pieces[i].y)
  place(2,540,290); place(3,738,289)
  assert.ok(letter.join(3))
  letter.move(3,-80,10)
  assert.equal(letter.pieces[3].x-letter.pieces[2].x,pieceWidth)
  assert.equal(letter.complete,false)
  for (const i of [1,0,4,5,6,7]) {
    place(i,letter.pieces[2].x+((i%4)-2)*pieceWidth,letter.pieces[2].y+(i>>2)*pieceHeight)
    assert.ok(letter.join(i))
  }
  assert.equal(letter.complete,true)
})

/** @Description Шифр скрывает две цифры и допускает ровно одну пару, сохраняя все дробные знаки. */
test(function uniqueDigits() {
  const code = cipher('+56,002128','+37,848143')
  assert.equal(code.latitude,'+5x,002128')
  assert.equal(code.longitude,'+y7,848143')
  const solutions = []
  for (let x=0;x<=9;x++) for(let y=0;y<=9;y++) if(code.check(x,y).every(Boolean)) solutions.push([x,y])
  assert.deepEqual(solutions,[[6,3]])
})
