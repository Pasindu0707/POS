import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { SyncFlushDto, SyncReportDto } from './dto/sync.dto';
import { SyncService } from './sync.service';

@ApiTags('sync')
@ApiBearerAuth()
@Controller('sync')
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Post('flush')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Idempotent batch ingestion of offline transactions (client UUIDs, Last-Write-Wins by clientCreatedAt)',
  })
  @ApiOkResponse({ type: SyncReportDto })
  flush(@Body() dto: SyncFlushDto, @CurrentUser() user: AuthUser): Promise<SyncReportDto> {
    return this.syncService.flush(dto, user);
  }
}
