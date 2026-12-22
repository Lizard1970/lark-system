package com.example.lark.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import com.fasterxml.jackson.annotation.JsonFormat;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 工单流转记录 t_ticket_flow
 *
 * 每次接单 / 转派 / 关闭都插一条，详情页按时间正序展示成时间线。
 * action 取值：CLAIM 接单 / TRANSFER 转派 / CLOSE 关闭
 */
@Data
@TableName("t_ticket_flow")
public class TicketFlow {

    @TableId(type = IdType.AUTO)
    private Long id;

    private Long ticketId;

    /** CLAIM / TRANSFER / CLOSE */
    private String action;

    private Long operatorId;
    private String operatorName;

    /** 操作说明，例如「梁宗挺 接单」「转派给 张工：需要 DBA 协助」 */
    private String remark;

    /** 流水只插入不修改，只需创建时间 */
    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
}
