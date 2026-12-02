use anchor_lang::prelude::*;

#[error_code]
pub enum BruteError {
    #[msg("Protocol is paused")]
    ProtocolPaused,
    #[msg("Market is inactive")]
    MarketInactive,
    #[msg("Only the protocol authority can perform this action")]
    Unauthorized,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Position size must be greater than zero")]
    ZeroSize,
    #[msg("Collateral is insufficient")]
    InsufficientCollateral,
    #[msg("Leverage exceeds the market maximum")]
    ExcessiveLeverage,
    #[msg("Invalid side")]
    InvalidSide,
    #[msg("Position is healthy")]
    NotLiquidatable,
    #[msg("Withdrawal would breach margin requirements")]
    WithdrawalBreachesMargin,
    #[msg("Invalid BRUTE mint")]
    InvalidMint,
    #[msg("Invalid collateral vault")]
    InvalidVault,
    #[msg("Oracle price is stale")]
    StaleOracle,
    #[msg("Oracle confidence interval is too wide")]
    OracleConfidenceTooWide,
    #[msg("Oracle feed id does not match the selected market")]
    FeedIdMismatch,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Protocol reserves are insufficient to settle this position")]
    InsufficientLiquidity,
    #[msg("Position exceeds the devnet max position size")]
    PositionTooLarge,
    #[msg("Market open interest limit reached")]
    OpenInterestLimit,
    #[msg("Market skew limit reached")]
    SkewLimit,
    #[msg("Position has changed since the trigger was signed")]
    PositionChanged,
    #[msg("The settlement oracle has not crossed the trigger price")]
    TriggerNotReached,
}
