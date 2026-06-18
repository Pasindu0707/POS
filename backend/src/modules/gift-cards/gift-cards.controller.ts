import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequiresFeature } from '../../common/decorators/requires-feature.decorator';
import { IssueGiftCardDto, TopUpGiftCardDto } from './dto/gift-card.dto';
import { GiftCardsService } from './gift-cards.service';

@ApiTags('gift cards')
@ApiBearerAuth()
@RequiresFeature('gift-cards')
@Controller('gift-cards')
export class GiftCardsController {
  constructor(private readonly giftCardsService: GiftCardsService) {}

  // Any authenticated user can look up a card balance at the register.
  @Get('lookup')
  @ApiOperation({ summary: 'Look up a gift card by its code' })
  @ApiQuery({ name: 'code', required: true })
  lookup(@Query('code') code: string) {
    return this.giftCardsService.lookup(code);
  }

  @Get()
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'List all gift cards' })
  list() {
    return this.giftCardsService.list();
  }

  @Get(':id/transactions')
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'Gift card ledger (issue / redeem / top-up)' })
  transactions(@Param('id', ParseUUIDPipe) id: string) {
    return this.giftCardsService.listTransactions(id);
  }

  @Post()
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'Issue (make / sell) a gift card with a starting balance' })
  issue(@Body() dto: IssueGiftCardDto) {
    return this.giftCardsService.issue(dto);
  }

  @Post(':id/top-up')
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'Add balance to a gift card' })
  topUp(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TopUpGiftCardDto) {
    return this.giftCardsService.topUp(id, dto);
  }

  @Patch(':id/deactivate')
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'Deactivate a gift card' })
  deactivate(@Param('id', ParseUUIDPipe) id: string) {
    return this.giftCardsService.setActive(id, false);
  }
}
