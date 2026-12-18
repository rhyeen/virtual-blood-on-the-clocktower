import { shuffleArray, shuffleNumberRange } from './shuffle';

afterEach(() => jest.restoreAllMocks());

test('shuffles the original array in place without losing duplicate entries', () => {
  jest.spyOn(Math, 'random').mockReturnValue(0);
  const items = ['one', 'one', 'two', 'three'];
  shuffleArray(items);
  expect(items).toEqual(['one', 'two', 'three', 'one']);
});

test('returns a permutation of the inclusive range, including negative values', () => {
  jest.spyOn(Math, 'random').mockReturnValue(0);
  expect(shuffleNumberRange(-2, 2)).toEqual([-1, 0, 1, 2, -2]);
});

test('returns an empty or single-element range without asking for randomness', () => {
  const random = jest.spyOn(Math, 'random');
  expect(shuffleNumberRange(3, 2)).toEqual([]);
  expect(shuffleNumberRange(3, 3)).toEqual([3]);
  expect(random).not.toHaveBeenCalled();
});
