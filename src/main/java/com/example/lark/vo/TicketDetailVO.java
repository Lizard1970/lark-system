package com.example.lark.vo;

import com.example.lark.entity.Ticket;
import com.example.lark.entity.TicketFlow;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.util.List;

/** 工单详情：主表字段 + 流转时间线 */
@Data
@EqualsAndHashCode(callSuper = true)
public class TicketDetailVO extends Ticket {

    private List<TicketFlow> flows;
}
