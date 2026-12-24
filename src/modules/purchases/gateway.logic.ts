import crypto from 'node:crypto';
import { env } from '../../config/env.js';

export type GatewayExpectedStatus = 'confirmed' | 'declined';

export interface GatewayDecision {
  expectedStatus: GatewayExpectedStatus;
  delayMs: number;
}

export function isValidCardNumber(cardNumber: string): boolean {
  return /^\d{16}$/.test(cardNumber);
}

function randomIntInclusive(min: number, max: number): number {
  const safeMin = Math.max(0, Math.floor(min));
  const safeMax = Math.max(safeMin, Math.floor(max));
  if (safeMin === safeMax) return safeMin;
  return crypto.randomInt(safeMin, safeMax + 1);
}

export function evaluateSimulatedCard(cardNumber: string): GatewayDecision {
  const suffix = cardNumber.slice(-4);

  if (suffix === '0001') {
    return {
      expectedStatus: 'confirmed',
      delayMs: randomIntInclusive(env.gatewayFastMinMs, env.gatewayFastMaxMs),
    };
  }

  if (suffix === '0002') {
    return {
      expectedStatus: 'declined',
      delayMs: randomIntInclusive(env.gatewayFastMinMs, env.gatewayFastMaxMs),
    };
  }

  if (suffix === '0003') {
    return {
      expectedStatus: 'confirmed',
      delayMs: randomIntInclusive(env.gatewaySlowMinMs, env.gatewaySlowMaxMs),
    };
  }

  if (suffix === '0004') {
    return {
      expectedStatus: 'declined',
      delayMs: randomIntInclusive(env.gatewaySlowMinMs, env.gatewaySlowMaxMs),
    };
  }

  return {
    expectedStatus: 'declined',
    delayMs: randomIntInclusive(env.gatewayFastMinMs, env.gatewayFastMaxMs),
  };
}
