const { readPaging, paginationMeta } = require("../../services/pagination");

describe("readPaging", () => {
  test("defaults to page 1 of 10", () => {
    expect(readPaging({})).toEqual({ page: 1, limit: 10, skip: 0 });
    expect(readPaging({ page: "", limit: "" })).toEqual({ page: 1, limit: 10, skip: 0 });
  });

  test("reads page and limit, and works out the skip", () => {
    expect(readPaging({ page: "3", limit: "25" })).toEqual({ page: 3, limit: 25, skip: 50 });
    expect(readPaging({ limit: "100" })).toEqual({ page: 1, limit: 100, skip: 0 });
  });

  test("takes its own default and maximum", () => {
    expect(readPaging({}, { defaultLimit: 5 })).toMatchObject({ limit: 5 });
    expect(readPaging({ limit: "20" }, { maxLimit: 20 })).toMatchObject({ limit: 20 });
    expect(readPaging({ limit: "21" }, { maxLimit: 20 }).problem).toMatch(/1 to 20/);
  });

  test.each([
    [{ page: "0" }],
    [{ page: "-1" }],
    [{ page: "1.5" }],
    [{ page: "abc" }],
    [{ page: "100001" }],
    [{ page: "1e300" }],
    [{ limit: "0" }],
    [{ limit: "101" }],
    [{ limit: "2.5" }],
    [{ limit: "ten" }],
    [{ page: ["1", "2"] }],
  ])("refuses %p", (query) => {
    expect(readPaging(query).problem).toEqual(expect.any(String));
  });
});

describe("paginationMeta", () => {
  test("describes a middle page", () => {
    expect(paginationMeta({ page: 2, limit: 10 }, 297208)).toEqual({
      page: 2,
      limit: 10,
      total: 297208,
      totalPages: 29721,
      hasNextPage: true,
      hasPrevPage: true,
    });
  });

  test("an empty list is page 1 of 1", () => {
    expect(paginationMeta({ page: 1, limit: 10 }, 0)).toEqual({
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 1,
      hasNextPage: false,
      hasPrevPage: false,
    });
  });

  test("the last page, and a page past it", () => {
    expect(paginationMeta({ page: 3, limit: 10 }, 30)).toMatchObject({ totalPages: 3, hasNextPage: false, hasPrevPage: true });
    expect(paginationMeta({ page: 9, limit: 10 }, 30)).toMatchObject({ totalPages: 3, hasNextPage: false, hasPrevPage: true });
  });
});
