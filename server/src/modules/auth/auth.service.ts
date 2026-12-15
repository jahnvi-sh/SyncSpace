
import bcrypt from "bcryptjs";
import { Prisma } from "../../../generated/prisma/client.js";

import { prisma } from "../../config/database.js";
import { AppError } from "../../utils/app-error.js";
import type { LoginInput, RegisterInput } from "./auth.schemas.js";

const SALT_ROUNDS = 12;

const safeUserSelect = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
  createdAt: true
} satisfies Prisma.UserSelect;

export async function registerUser(input: RegisterInput) {
  const existingUser = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true }
  });

  if (existingUser) {
    throw new AppError("An account with this email already exists", 409);
  }

  const passwordHash = await bcrypt.hash(
    input.password,
    SALT_ROUNDS
  );

  try {
    return await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash
      },
      select: safeUserSelect
    });
  } catch (error) {
  if (
    error instanceof Error &&
    "code" in error &&
    error.code === "P2002"
  ) {
    throw new AppError("An account with this email already exists", 409);
  }

  throw error;
}
}

export async function loginUser(input: LoginInput) {
  const user = await prisma.user.findUnique({
    where: { email: input.email }
  });

  if (!user) {
    throw new AppError("Invalid email or password", 401);
  }

  const passwordMatches = await bcrypt.compare(
    input.password,
    user.passwordHash
  );

  if (!passwordMatches) {
    throw new AppError("Invalid email or password", 401);
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt
  };
}

export async function getUserById(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: safeUserSelect
  });

  if (!user) {
    throw new AppError("User account no longer exists", 401);
  }

  return user;
}
