import mongoose from "mongoose";

/**
 * Validates whether a given string is a valid 24-character hex MongoDB ObjectId.
 */
export function isValidObjectId(id: unknown): boolean {
  if (typeof id !== "string" || !id.trim()) {
    return false;
  }
  return (
    mongoose.Types.ObjectId.isValid(id) &&
    new mongoose.Types.ObjectId(id).toString() === id.trim()
  );
}

export interface PaginationParams {
  page: number;
  limit: number;
  skip: number;
}

/**
 * Parses and validates pagination parameters from URL search params.
 * Throws a ValidationError if the values are non-numeric or negative.
 */
export function parsePaginationParams(
  searchParams: URLSearchParams,
  defaultLimit = 12,
  maxLimit = 100
): { page: number; limit: number; skip: number; error?: string } {
  const pageStr = searchParams.get("page");
  const limitStr = searchParams.get("limit");

  let page = 1;
  let limit = defaultLimit;

  if (pageStr !== null) {
    const parsedPage = Number(pageStr);
    if (!Number.isInteger(parsedPage) || parsedPage < 1) {
      return {
        page: 1,
        limit: defaultLimit,
        skip: 0,
        error: "Query parameter 'page' must be a positive integer greater than or equal to 1.",
      };
    }
    page = parsedPage;
  }

  if (limitStr !== null) {
    const parsedLimit = Number(limitStr);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1) {
      return {
        page,
        limit: defaultLimit,
        skip: (page - 1) * defaultLimit,
        error: "Query parameter 'limit' must be a positive integer greater than or equal to 1.",
      };
    }
    if (parsedLimit > maxLimit) {
      return {
        page,
        limit: defaultLimit,
        skip: (page - 1) * defaultLimit,
        error: `Query parameter 'limit' cannot exceed maximum allowed limit of ${maxLimit}.`,
      };
    }
    limit = parsedLimit;
  }

  const skip = (page - 1) * limit;

  return { page, limit, skip };
}

export interface SortParams {
  sortBy: string;
  order: "asc" | "desc";
  sortOrderNum: 1 | -1;
}

/**
 * Validates and parses sorting parameters against allowed fields.
 */
export function parseSortParams(
  searchParams: URLSearchParams,
  allowedFields: string[],
  defaultField = "createdAt",
  defaultOrder: "asc" | "desc" = "desc"
): { sortBy: string; order: "asc" | "desc"; sortOrderNum: 1 | -1; error?: string } {
  const sortByParam = searchParams.get("sortBy") || searchParams.get("sort");
  const orderParam = searchParams.get("order")?.toLowerCase();

  let sortBy = defaultField;
  let order = defaultOrder;

  if (sortByParam) {
    if (!allowedFields.includes(sortByParam)) {
      return {
        sortBy: defaultField,
        order: defaultOrder,
        sortOrderNum: defaultOrder === "asc" ? 1 : -1,
        error: `Invalid sort field '${sortByParam}'. Allowed fields are: ${allowedFields.join(", ")}.`,
      };
    }
    sortBy = sortByParam;
  }

  if (orderParam) {
    if (orderParam !== "asc" && orderParam !== "desc") {
      return {
        sortBy,
        order: defaultOrder,
        sortOrderNum: defaultOrder === "asc" ? 1 : -1,
        error: "Query parameter 'order' must be either 'asc' or 'desc'.",
      };
    }
    order = orderParam;
  }

  return {
    sortBy,
    order,
    sortOrderNum: order === "asc" ? 1 : -1,
  };
}

/**
 * Sanitizes search input to prevent regex injection.
 */
export function sanitizeSearchString(input: string | null): string {
  if (!input) return "";
  const trimmed = input.trim();
  // Escape special regex characters
  return trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

