// Paging for every list endpoint: ?page=1&limit=10. A list answers
//   { data: [...], pagination: { page, limit, total, totalPages, hasNextPage, hasPrevPage } }
// so no request can ask for a whole collection at once.

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

// Reads ?page and ?limit. Returns { page, limit, skip }, or { problem } with
// the message for a 400 when either is not a whole number in range.
const readPaging = (query = {}, { defaultLimit = DEFAULT_LIMIT, maxLimit = MAX_LIMIT } = {}) => {
  const page = query.page === undefined || query.page === "" ? 1 : Number(query.page);
  const limit = query.limit === undefined || query.limit === "" ? defaultLimit : Number(query.limit);
  // Past this skip MongoDB would walk millions of documents for an empty page.
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) {
    return { problem: "page must be a whole number from 1 to 100000." };
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > maxLimit) {
    return { problem: `limit must be a whole number from 1 to ${maxLimit}.` };
  }
  return { page, limit, skip: (page - 1) * limit };
};

// The pagination block for `total` matching records. totalPages is at least 1,
// so an empty list is "page 1 of 1".
const paginationMeta = ({ page, limit }, total) => {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
};

// One page of Model.find(filter): runs the page query and the count together.
// `build` adds sort, populate, select and the like to the page query. Not for
// use inside a transaction (the two queries run at once).
const findPage = async (Model, filter, paging, build = (query) => query) => {
  const [data, total] = await Promise.all([
    build(Model.find(filter)).skip(paging.skip).limit(paging.limit),
    Model.countDocuments(filter),
  ]);
  return { data, pagination: paginationMeta(paging, total) };
};

// One page of an aggregation `pipeline` (sorted already), counted in the same
// round trip with $facet.
const aggregatePage = async (Model, pipeline, paging) => {
  const [result] = await Model.aggregate([
    ...pipeline,
    {
      $facet: {
        data: [{ $skip: paging.skip }, { $limit: paging.limit }],
        total: [{ $count: "count" }],
      },
    },
  ]);
  return { data: result.data, pagination: paginationMeta(paging, result.total[0]?.count ?? 0) };
};

// Express helper: reads the paging for `req`, or answers 400 and returns null.
const pagingOr400 = (req, res, options) => {
  const paging = readPaging(req.query, options);
  if (paging.problem) {
    res.status(400).json({ message: paging.problem });
    return null;
  }
  return paging;
};

module.exports = { DEFAULT_LIMIT, MAX_LIMIT, readPaging, paginationMeta, findPage, aggregatePage, pagingOr400 };
