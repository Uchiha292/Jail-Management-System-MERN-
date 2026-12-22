// What a request gets when something fails: a message for the page to show,
// and nothing else. The error itself (driver messages, collection and index
// names, the values in a query) is logged on the server only: it helps
// whoever runs the server and would only help an attacker.

const serverError = (res, error, message = "Something went wrong on the server. Please try again.") => {
  console.error(message, error);
  return res.status(500).json({ message });
};

// The message for a 400 when Mongoose refuses what a request sent (a
// ValidationError or CastError). Messages written in the schemas ("Age must
// be a whole number.") are kept; a value Mongoose could not read becomes
// "<field> is not valid." rather than Mongoose's text, which repeats the
// value and names the model.
const inputProblem = (error) => {
  const notValid = (path) => `${path === "_id" ? "The ID" : `The ${path}`} is not valid.`;
  if (error.name === "CastError") return notValid(error.path);
  if (error.name === "ValidationError") {
    return Object.values(error.errors)
      .map((e) => (e.name === "CastError" ? notValid(e.path) : e.message))
      .join(" ");
  }
  return "The request is not valid.";
};

const isInputError = (error) => error?.name === "ValidationError" || error?.name === "CastError";

module.exports = { serverError, inputProblem, isInputError };
