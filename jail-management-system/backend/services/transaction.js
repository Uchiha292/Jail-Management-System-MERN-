// Runs several database writes as one: either all of them happen or none do,
// and two transactions writing the same document cannot interleave (MongoDB
// aborts one with a write conflict and Mongoose runs it again).
//
// Every query made inside `fn`, however deep, joins the transaction on its
// own (transactionAsyncLocalStorage), so code called from `fn` needs no
// session argument. Queries inside must run one after another, not in
// Promise.all: a transaction is one sequence of operations.
//
// Transactions need MongoDB running as a replica set. Atlas always is; a
// local mongod needs `--replSet rs0` and `rs.initiate()` once (see README).
const mongoose = require("mongoose");

mongoose.set("transactionAsyncLocalStorage", true);

const inTransaction = (fn) => mongoose.connection.transaction(fn);

module.exports = { inTransaction };
